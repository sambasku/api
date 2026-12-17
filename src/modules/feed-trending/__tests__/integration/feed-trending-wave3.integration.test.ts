import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const NOW = new Date('2026-12-16T05:00:00.000Z');
const HOUR = 3600_000;
const id = (p: string, n: number) => `01W3_${p}${String(n).padStart(20 - p.length, '0')}`.slice(0, 26);
const AUTHOR = id('USER', 9);
const P_REPLIED = id('PANTN', 1);
const P_REACTED = id('PANTN', 2);
const P_REPORTED = id('PANTN', 3);
const P_TAKEDOWN = id('PANTN', 4);
const TA_HOT = id('TUTUR', 1);
const TA_DRAFT = id('TUTUR', 2);

describe.skipIf(!hasTestDb)('feed-trending gelombang 3: pantun, tutur adat (#472)', () => {
  beforeEach(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    await db.insert(schema.users).values(
      [1, 2, 3, 9].map((n) => ({
        id: id('USER', n),
        username: `w3user${n}`,
        displayName: `w3user${n}`,
        email: `w3user${n}@test.com`,
        passwordHash: 'hash',
      })),
    );
    const pantun = (pid: string, status: 'published' | 'taken_down' = 'published') => ({
      id: pid,
      userId: AUTHOR,
      rhymeScheme: 'ABAB' as const,
      lines: [`Baris satu ${pid.slice(-2)}`, 'dua', 'tiga', 'empat'],
      status,
    });
    await db.insert(schema.pantuns).values([
      pantun(P_REPLIED),
      pantun(P_REACTED),
      pantun(P_REPORTED),
      pantun(P_TAKEDOWN, 'taken_down'),
    ]);
    const reply = (pid: string, n: number) => ({
      parentId: pid,
      userId: id('USER', n),
      rhymeScheme: 'ABAB' as const,
      lines: ['a', 'b', 'c', 'd'],
      status: 'published' as const,
      createdAt: new Date(NOW.getTime() - HOUR),
    });
    // 2 penulis unik membalas P_REPLIED (+ 1 balasan oleh pembuatnya sendiri: tidak dihitung)
    await db.insert(schema.pantunReplies).values([
      reply(P_REPLIED, 1),
      reply(P_REPLIED, 2),
      { ...reply(P_REPLIED, 9) },
    ]);
    // 3 pemberi reaksi unik pada P_REACTED, P_REPORTED, P_TAKEDOWN
    for (const pid of [P_REACTED, P_REPORTED, P_TAKEDOWN]) {
      await db.insert(schema.pantunReactions).values(
        [1, 2, 3].map((n) => ({
          targetType: 'pantun' as const,
          targetId: pid,
          userId: id('USER', n),
          kind: 'love' as const,
          createdAt: new Date(NOW.getTime() - HOUR),
        })),
      );
    }
    await db.insert(schema.pantunReports).values({
      targetType: 'pantun',
      targetId: P_REPORTED,
      userId: id('USER', 1),
      reasonCode: 'spam',
    });

    await db.insert(schema.tuturAdatCategories).values({ id: 'tacat-w3', name: 'Kategori' });
    const entry = (eid: string, slug: string, status: 'published' | 'draft') => ({
      id: eid,
      slug,
      title: `Judul ${slug}`,
      bodyMd: 'isi',
      categoryId: 'tacat-w3',
      createdBy: AUTHOR,
      status,
      publishedAt: NOW,
    });
    await db.insert(schema.tuturAdatEntries).values([
      entry(TA_HOT, 'adat-w3', 'published'),
      entry(TA_DRAFT, 'draf-w3', 'draft'),
    ]);
    for (const eid of [TA_HOT, TA_DRAFT]) {
      await db.insert(schema.tuturAdatComments).values(
        [1, 2].map((n) => ({
          entryId: eid,
          userId: id('USER', n),
          body: 'komentar',
          status: 'published' as const,
          createdAt: new Date(NOW.getTime() - HOUR),
        })),
      );
    }
  });

  async function run() {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { SyncFeedTrendingUseCase } = await import('../../application/sync-feed-trending.use-case');
    const { FeedTrendingRepositoryImpl } = await import('../../infrastructure/feed-trending.repository.impl');
    const { PantunTrendingSource } = await import('../../infrastructure/sources/pantun.source');
    const { TuturAdatTrendingSource } = await import('../../infrastructure/sources/tutur-adat.source');
    const db = getTestDb();
    await new SyncFeedTrendingUseCase(
      [new PantunTrendingSource(db), new TuturAdatTrendingSource(db)],
      new FeedTrendingRepositoryImpl(db),
    ).execute(NOW);
    return db;
  }

  it('sinkron: balasan + reaksi, tanpa pembuat; laporan terbuka, takedown, draft ditahan', async () => {
    const db = await run();
    const { feedTrending } = await import('@/shared/database/drizzle/schema');
    const rows = await db.select().from(feedTrending);
    expect(rows.map((r) => `${r.entityType}:${r.entityId}:${r.reason}`).sort()).toEqual(
      [
        `pantun:${P_REPLIED}:commented`,
        `pantun:${P_REACTED}:reacted`,
        `tutur_adat:${TA_HOT}:commented`,
      ].sort(),
    );
  });

  it('feed: pantun = id + baris pertama; tutur adat = slug; pembuat tidak melihat miliknya', async () => {
    const db = await run();
    const { FeedTrendingFeedRepositoryImpl } = await import(
      '../../infrastructure/feed-trending-feed.repository.impl'
    );
    const repo = new FeedTrendingFeedRepositoryImpl(db);
    const rows = await repo.listVisible({ now: NOW });
    const pantun = rows.find((r) => r.entityId === P_REACTED);
    expect(pantun).toMatchObject({ entityType: 'pantun', slug: P_REACTED, title: expect.stringContaining('Baris satu') });
    expect(rows.find((r) => r.entityId === TA_HOT)).toMatchObject({ slug: 'adat-w3', title: 'Judul adat-w3' });

    expect(await repo.listVisible({ now: NOW, excludeUserId: AUTHOR })).toEqual([]);
  });
});
