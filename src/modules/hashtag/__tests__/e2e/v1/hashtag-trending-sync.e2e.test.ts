import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { desc } from 'drizzle-orm';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Hashtag trending sync', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    db = getTestDb();
  });

  beforeEach(async () => {
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(db);
  });

  it('unique authors: banyak post 1 author = 1; spike ditulis; kosong tidak wipe', async () => {
    const schema = await import('@/shared/database/drizzle/schema');
    const { HashtagTrendingRepositoryImpl } = await import(
      '@/modules/hashtag/infrastructure/hashtag-trending.repository.impl'
    );
    const { SyncHashtagTrendingUseCase } = await import(
      '@/modules/hashtag/application/sync-hashtag-trending.use-case'
    );

    // 2026-12-18 10:00 WIB
    const now = new Date('2026-12-18T03:00:00.000Z');
    const recentTs = new Date('2026-12-17T12:00:00.000Z'); // dalam jendela recent

    const authors = [
      ulid26('01HTRENDAUTH0'),
      ulid26('01HTRENDAUTH1'),
      ulid26('01HTRENDAUTH2'),
    ];
    await db.insert(schema.users).values(
      authors.map((id, i) => ({
        id,
        username: `httrend${i}xx`,
        displayName: `HT ${i}`,
        email: `httrend${i}@test.com`,
        passwordHash: 'x',
      })),
    );

    const tagId = ulid26('01HTRENDTAG00');
    await db.insert(schema.hashtags).values({
      id: tagId,
      tag: 'gawai',
      createdAt: recentTs,
    });

    // 5 uses dari 3 author (author0 post 3x) → recentAuthors = 3
    const uses = [
      { author: authors[0]!, n: 0 },
      { author: authors[0]!, n: 1 },
      { author: authors[0]!, n: 2 },
      { author: authors[1]!, n: 3 },
      { author: authors[2]!, n: 4 },
    ];
    await db.insert(schema.hashtagUses).values(
      uses.map((u) => ({
        id: ulid26(`01HTRENDUSE${String(u.n).padStart(2, '0')}`),
        hashtagId: tagId,
        sourceKind: 'jinye' as const,
        sourceId: ulid26(`01HTRENDJIN${String(u.n).padStart(2, '0')}`),
        authorId: u.author,
        createdAt: recentTs,
      })),
    );

    const repo = new HashtagTrendingRepositoryImpl(db);
    const uc = new SyncHashtagTrendingUseCase(repo);
    const first = await uc.execute(now);
    expect(first.generation).not.toBeNull();
    expect(first.written).toBe(1);

    const rows = await db
      .select()
      .from(schema.hashtagTrending)
      .orderBy(desc(schema.hashtagTrending.score));
    expect(rows).toHaveLength(1);
    expect(rows[0].tag).toBe('gawai');
    expect(rows[0].recentAuthors).toBe(3);

    // Run kosong (hapus uses) → jangan wipe generation lama
    await db.delete(schema.hashtagUses);
    const second = await uc.execute(now);
    expect(second.generation).toBeNull();
    expect(second.written).toBe(0);

    const still = await db.select().from(schema.hashtagTrending);
    expect(still).toHaveLength(1);
    expect(still[0].generation).toBe(first.generation);
  });
});
