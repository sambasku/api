import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const NOW = new Date('2026-12-16T08:00:00.000Z');
const LANG = '01FT_LANG0000000000000001';
const OWNER = '01FT_USER0000000000000001';
const WORD_HOT = '01FT_WORD0000000000000001';
const WORD_DRAFT = '01FT_WORD0000000000000002';
const WORD_QUIET = '01FT_WORD0000000000000003';
const PLACE_HOT = '01FT_PLACE000000000000001';

describe.skipIf(!hasTestDb)('FeedTrending sync (#472)', () => {
  beforeEach(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);

    await db.insert(schema.languages).values({ id: LANG, code: 'sbb', name: 'Sambas' });
    const userRow = (id: string, n: string) => ({
      id,
      username: n,
      displayName: n,
      email: `${n}@test.com`,
      passwordHash: 'hash',
    });
    await db.insert(schema.users).values([
      userRow(OWNER, 'ftowner1'),
      ...[1, 2, 3, 4, 5, 6].map((n) => userRow(`01FT_USER00000000000000V${n}`, `ftvoter${n}`)),
    ]);
    const word = (id: string, lemma: string, status: string) => ({
      id,
      lemma,
      languageId: LANG,
      status,
      createdBy: OWNER,
      wordType: 'word',
    });
    await db.insert(schema.words).values([
      word(WORD_HOT, 'makatn', 'published'),
      word(WORD_DRAFT, 'rahsia', 'draft'),
      word(WORD_QUIET, 'sunyi', 'published'),
    ]);
    await db.insert(schema.places).values({
      id: PLACE_HOT,
      slug: 'pantai-test',
      name: 'Pantai Test',
      category: 'pantai',
      shortDescription: 'tes',
      status: 'published',
    });

    const day = searchDayWib(NOW);
    const views = (entity: 'wordId' | 'placeId', id: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ [entity]: id, day, viewerKey: `u:v${i}`, count: 1 }));
    await db.insert(schema.wordViews).values([
      ...views('wordId', WORD_HOT, 8),
      ...views('wordId', WORD_DRAFT, 8),
      ...views('wordId', WORD_QUIET, 2),
    ] as (typeof schema.wordViews.$inferInsert)[]);
    await db.insert(schema.placeViews).values(
      views('placeId', PLACE_HOT, 6) as (typeof schema.placeViews.$inferInsert)[],
    );
    // 2 penulis berbeda (bukan pembuat) komentar di kata QUIET 1 jam lalu
    await db.insert(schema.comments).values(
      [1, 2].map((n) => ({
        wordId: WORD_QUIET,
        userId: `01FT_USER00000000000000V${n}`,
        body: 'ramai',
        status: 'published',
        createdAt: new Date(NOW.getTime() - 60 * 60 * 1000),
      })),
    );
  });

  async function runSync(at: Date) {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { SyncFeedTrendingUseCase } = await import('../../application/sync-feed-trending.use-case');
    const { FeedTrendingRepositoryImpl } = await import(
      '../../infrastructure/feed-trending.repository.impl'
    );
    const { WordTrendingSource } = await import('../../infrastructure/sources/word.source');
    const { PlaceTrendingSource } = await import('../../infrastructure/sources/place.source');
    const db = getTestDb();
    const uc = new SyncFeedTrendingUseCase(
      [new WordTrendingSource(db), new PlaceTrendingSource(db)],
      new FeedTrendingRepositoryImpl(db),
    );
    return { db, result: await uc.execute(at) };
  }

  it('menulis hanya entitas published yang lolos ambang, satu baris per entitas', async () => {
    const { db, result } = await runSync(NOW);
    const { feedTrending } = await import('@/shared/database/drizzle/schema');
    const rows = await db.select().from(feedTrending);

    expect(result.generation).toBe(Math.floor(NOW.getTime() / 1000));
    expect(
      rows.map((r) => `${r.entityType}:${r.entityId}:${r.reason}`).sort(),
    ).toEqual([
      `place:${PLACE_HOT}:viewed`,
      `word:${WORD_HOT}:viewed`,
      `word:${WORD_QUIET}:commented`,
    ]);
  });

  it('menyimpan 2 generation terakhir, generation tertua dibuang', async () => {
    await runSync(new Date(NOW.getTime()));
    await runSync(new Date(NOW.getTime() + 60_000));
    const { db } = await runSync(new Date(NOW.getTime() + 120_000));
    const { feedTrending } = await import('@/shared/database/drizzle/schema');
    const gens = new Set((await db.select().from(feedTrending)).map((r) => r.generation));

    expect([...gens].sort()).toEqual([
      Math.floor(NOW.getTime() / 1000) + 60,
      Math.floor(NOW.getTime() / 1000) + 120,
    ]);
  });

  it('tanpa kandidat: tidak menulis, snapshot lama tetap', async () => {
    const { db } = await runSync(NOW);
    const { feedTrending, wordViews, placeViews, comments } = await import(
      '@/shared/database/drizzle/schema'
    );
    await db.delete(wordViews);
    await db.delete(placeViews);
    await db.delete(comments);
    const { result } = await runSync(new Date(NOW.getTime() + 60_000));
    expect(result.generation).toBeNull();
    expect((await db.select().from(feedTrending)).length).toBe(3);
  });
});
