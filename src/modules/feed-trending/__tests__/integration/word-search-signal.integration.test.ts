import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const LANG = '01WS_LANG0000000000000001';
const WORD = '01WS_WORD0000000000000001';
const DRAFT = '01WS_WORD0000000000000002';

describe.skipIf(!hasTestDb)('POST /words/:id/view?src=search (#472)', () => {
  beforeEach(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    await db.insert(schema.languages).values({ id: LANG, code: 'sbb', name: 'Sambas' });
    await db.insert(schema.users).values({
      id: '01WS_USER0000000000000001',
      username: 'wsowner1',
      displayName: 'wsowner1',
      email: 'wsowner1@test.com',
      passwordHash: 'hash',
    });
    const word = (id: string, status: string) => ({
      id,
      lemma: id,
      languageId: LANG,
      status,
      createdBy: '01WS_USER0000000000000001',
      wordType: 'word',
    });
    await db.insert(schema.words).values([word(WORD, 'published'), word(DRAFT, 'draft')]);
  });

  async function setup() {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { WordViewsRepositoryImpl } = await import(
      '@/modules/word/infrastructure/word-views.repository.impl'
    );
    const db = getTestDb();
    return { db, repo: new WordViewsRepositoryImpl(db) };
  }

  it('src=search: tercatat sekali per pencari per hari, view biasa tidak', async () => {
    const { db, repo } = await setup();
    const { wordSearchDaily, wordViews } = await import('@/shared/database/drizzle/schema');

    await repo.recordViewById(WORD, 'u:a'); // view biasa
    await repo.recordViewById(WORD, 'u:b', true);
    await repo.recordViewById(WORD, 'u:b', true); // ulang = dedupe

    expect((await db.select().from(wordViews)).length).toBe(2);
    const search = await db.select().from(wordSearchDaily);
    expect(search.map((r) => r.viewerKey)).toEqual(['u:b']);
  });

  it('kata draft tidak tercatat sebagai pencarian', async () => {
    const { db, repo } = await setup();
    const { wordSearchDaily } = await import('@/shared/database/drizzle/schema');
    await repo.recordViewById(DRAFT, 'u:a', true);
    expect((await db.select().from(wordSearchDaily)).length).toBe(0);
  });
});
