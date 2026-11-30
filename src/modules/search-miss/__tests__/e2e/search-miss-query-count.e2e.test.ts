import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

/**
 * Publik GET /search-misses harus hemat: filter denorm columns, tanpa
 * EXISTS fulfilment/pending per baris. Target ≤2 execute Turso.
 */
describe.skipIf(!hasTestDb)('Search miss public list query budget', () => {
  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);

    const now = new Date();
    await db.insert(schema.searchMisses).values([
      {
        id: '01SMQC_MISS000000000000001',
        term: 'kwintal',
        direction: 'lemma',
        hitCount: 5,
        isVisible: true,
        isFulfilled: false,
        hasPendingContribution: false,
        lastSearchedAt: now,
        createdAt: now,
      },
      {
        id: '01SMQC_MISS000000000000002',
        term: 'kalintiak',
        direction: 'lemma',
        hitCount: 3,
        isVisible: true,
        isFulfilled: false,
        hasPendingContribution: false,
        lastSearchedAt: now,
        createdAt: now,
      },
      {
        id: '01SMQC_MISS000000000000003',
        term: 'sudahada',
        direction: 'lemma',
        hitCount: 9,
        isVisible: true,
        isFulfilled: true,
        hasPendingContribution: false,
        lastSearchedAt: now,
        createdAt: now,
      },
    ]);
  });

  it('list public stays within query budget and skips fulfilled', async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const { SearchMissRepositoryImpl } = await import(
      '../../infrastructure/search-miss.repository.impl'
    );

    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    let queryCount = 0;
    const sqls: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount++;
      const arg = args[0] as { sql?: string } | string | undefined;
      const text = typeof arg === 'string' ? arg : (arg?.sql ?? '');
      sqls.push(text);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };

    const repo = new SearchMissRepositoryImpl(drizzle(client, { schema }));
    queryCount = 0;
    sqls.length = 0;
    const page = await repo.list({ scope: 'public', limit: 20 });

    expect(page.items.map((i) => i.term)).toEqual(['kwintal', 'kalintiak']);
    expect(page.items.every((i) => i.isFulfilled === false)).toBe(true);
    expect(queryCount).toBeLessThanOrEqual(2);
    const joined = sqls.join('\n').toLowerCase();
    expect(joined).not.toMatch(/from\s+words/);
    expect(joined).not.toMatch(/word_variants/);
    expect(joined).not.toMatch(/meaning_translations/);
  });
});
