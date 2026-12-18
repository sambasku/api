import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Hub search query budget', () => {
  let queryCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const seedDb = getTestDb();
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const schema = await import('@/shared/database/drizzle/schema');
    await truncateAll(seedDb);

    const now = Date.now();
    await seedDb.insert(schema.hashtags).values([
      {
        id: ulid26('01HUBTAGGAWAI0'),
        tag: 'gawai',
        createdAt: new Date(now),
      },
      {
        id: ulid26('01HUBTAGGAWAI1'),
        tag: 'gawairaya',
        createdAt: new Date(now),
      },
    ]);

    const authorId = ulid26('01HUBAUTHOR000');
    await seedDb.insert(schema.users).values({
      id: authorId,
      username: 'hubsearcher',
      displayName: 'Hub Searcher',
      email: 'hubsearch@test.com',
      passwordHash: 'x',
    });

    await seedDb.insert(schema.jinye).values({
      id: ulid26('01HUBJINYE00000'),
      userId: authorId,
      body: 'seru banget gawai tahun ini',
      status: 'published',
      createdAt: new Date(now),
    });
  });

  beforeEach(async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount++;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };
    db = drizzle(client, { schema });
  });

  it('searchHashtags <= 1 execute', async () => {
    const { HubSearchRepositoryImpl } = await import(
      '@/modules/hub-search/infrastructure/hub-search.repository.impl'
    );
    queryCount = 0;
    const repo = new HubSearchRepositoryImpl(db);
    const hits = await repo.searchHashtags('gawai', 10);
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(queryCount).toBeLessThanOrEqual(1);
  });

  it('searchContent UNION <= 1 execute', async () => {
    const { HubSearchRepositoryImpl } = await import(
      '@/modules/hub-search/infrastructure/hub-search.repository.impl'
    );
    queryCount = 0;
    const repo = new HubSearchRepositoryImpl(db);
    const hits = await repo.searchContent('gawai', 10);
    expect(hits.some((h) => h.sourceKind === 'jinye')).toBe(true);
    expect(queryCount).toBeLessThanOrEqual(1);
  });

  it('searchExplore UNION <= 1 execute', async () => {
    const { HubSearchRepositoryImpl } = await import(
      '@/modules/hub-search/infrastructure/hub-search.repository.impl'
    );
    queryCount = 0;
    const repo = new HubSearchRepositoryImpl(db);
    await repo.searchExplore('gawai', 10);
    expect(queryCount).toBeLessThanOrEqual(1);
  });
});
