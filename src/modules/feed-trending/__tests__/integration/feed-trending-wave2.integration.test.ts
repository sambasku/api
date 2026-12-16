import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { searchDayWib } from '@/shared/database/drizzle/schema/search-daily.schema';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const NOW = new Date('2026-12-16T05:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const id = (p: string, n: number) => `01W2_${p}${String(n).padStart(20 - p.length, '0')}`.slice(0, 26);

const USAHA_HOT = id('USAHA', 1);
const USAHA_DRAFT = id('USAHA', 2);
const USAHA_REPORTED = id('USAHA', 3);
const USAHA_RESOLVED = id('USAHA', 4);
const ARTICLE_HOT = id('ARTCL', 1);
const EV_SOON = id('EVENT', 1);
const EV_PAST = id('EVENT', 2);
const EV_CANCELLED = id('EVENT', 3);
const EV_FAR = id('EVENT', 4);

describe.skipIf(!hasTestDb)('feed-trending gelombang 2: usaha, artikel, acara (#472)', () => {
  beforeEach(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    await db.insert(schema.users).values(
      [1, 2, 3, 4].map((n) => ({
        id: id('USER', n),
        username: `w2user${n}`,
        displayName: `w2user${n}`,
        email: `w2user${n}@test.com`,
        passwordHash: 'hash',
      })),
    );
    await db.insert(schema.usahas).values([
      { id: USAHA_HOT, slug: 'warung-w2', name: 'Warung W2', publishStatus: 'published', coverUrl: 'https://cdn.example/u.jpg', authorId: id('USER', 4) },
      { id: USAHA_REPORTED, slug: 'lapor-w2', name: 'Lapor W2', publishStatus: 'published' },
      { id: USAHA_RESOLVED, slug: 'beres-w2', name: 'Beres W2', publishStatus: 'published' },
      { id: USAHA_DRAFT, slug: 'draf-w2', name: 'Draf W2', publishStatus: 'draft' },
    ]);
    await db.insert(schema.encyclopediaCategories).values({ id: 'cat-w2', name: 'Kategori W2' });
    await db.insert(schema.articles).values({
      id: ARTICLE_HOT,
      slug: 'artikel-w2',
      title: 'Artikel W2',
      bodyMd: 'isi',
      categoryId: 'cat-w2',
      authorUserId: id('USER', 4),
      status: 'published',
    });
    await db.insert(schema.eventCategories).values({ id: 'evcat-w2', name: 'Kategori Acara' });
    const ev = (eid: string, slug: string, startsInDays: number, extra: object = {}) => ({
      id: eid,
      slug,
      name: slug,
      description: 'x',
      categoryId: 'evcat-w2',
      locationText: 'Sambas',
      status: 'published' as const,
      startsAt: new Date(NOW.getTime() + startsInDays * DAY),
      endsAt: new Date(NOW.getTime() + (startsInDays + 0.1) * DAY),
      posterUrls: ['https://cdn.example/p.jpg'],
      ...extra,
    });
    await db.insert(schema.events).values([
      ev(EV_SOON, 'soon-w2', 3, { authorId: id('USER', 4) }),
      ev(EV_PAST, 'past-w2', -2),
      ev(EV_CANCELLED, 'cancel-w2', 3, { cancelledAt: NOW }),
      ev(EV_FAR, 'far-w2', 30),
    ]);

    const day = searchDayWib(NOW);
    const views = (n: number) => Array.from({ length: n }, (_, i) => ({ day, viewerKey: `d:v${i}` }));
    await db.insert(schema.usahaViews).values(
      [...views(6).map((v) => ({ ...v, usahaId: USAHA_HOT })), ...views(6).map((v) => ({ ...v, usahaId: USAHA_DRAFT }))],
    );
    await db.insert(schema.usahaViews).values(
      [USAHA_REPORTED, USAHA_RESOLVED].flatMap((uid) => views(6).map((v) => ({ ...v, usahaId: uid }))),
    );
    await db.insert(schema.usahaReports).values([
      { usahaId: USAHA_REPORTED, userId: id('USER', 1), reasonCode: 'spam', status: 'open' },
      { usahaId: USAHA_RESOLVED, userId: id('USER', 1), reasonCode: 'spam', status: 'resolved' },
    ]);
    await db.insert(schema.articleViews).values(views(6).map((v) => ({ ...v, articleId: ARTICLE_HOT })));
    // 3 orang berencana hadir di tiap acara (tiga di antaranya harus tersaring)
    for (const eid of [EV_SOON, EV_PAST, EV_CANCELLED, EV_FAR]) {
      await db.insert(schema.eventGoings).values(
        [1, 2, 3].map((n) => ({ eventId: eid, userId: id('USER', n), createdAt: new Date(NOW.getTime() - 3600_000) })),
      );
    }
  });

  async function run(at: Date) {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { SyncFeedTrendingUseCase } = await import('../../application/sync-feed-trending.use-case');
    const { FeedTrendingRepositoryImpl } = await import('../../infrastructure/feed-trending.repository.impl');
    const { UsahaTrendingSource } = await import('../../infrastructure/sources/usaha.source');
    const { ArticleTrendingSource } = await import('../../infrastructure/sources/article.source');
    const { EventTrendingSource } = await import('../../infrastructure/sources/event.source');
    const db = getTestDb();
    const uc = new SyncFeedTrendingUseCase(
      [new UsahaTrendingSource(db), new ArticleTrendingSource(db), new EventTrendingSource(db)],
      new FeedTrendingRepositoryImpl(db),
    );
    await uc.execute(at);
    return db;
  }

  it('sinkron: hanya published; acara hanya yang akan datang, tidak batal, <= 14 hari', async () => {
    const db = await run(NOW);
    const { feedTrending } = await import('@/shared/database/drizzle/schema');
    const rows = await db.select().from(feedTrending);
    expect(rows.map((r) => `${r.entityType}:${r.entityId}:${r.reason}`).sort()).toEqual(
      [
        `article:${ARTICLE_HOT}:viewed`,
        `event:${EV_SOON}:going`,
        `usaha:${USAHA_HOT}:viewed`,
        `usaha:${USAHA_RESOLVED}:viewed`,
      ].sort(),
    );
  });

  it('H10: usaha dengan laporan terbuka ditahan (USAHA_REPORTED tidak ada di snapshot)', async () => {
    const db = await run(NOW);
    const { feedTrending } = await import('@/shared/database/drizzle/schema');
    const ids = (await db.select().from(feedTrending)).map((r) => r.entityId);
    expect(ids).not.toContain(USAHA_REPORTED);
  });

  it('pembuat tidak melihat karyanya sendiri di Rekomendasi (usaha, artikel, acara)', async () => {
    const db = await run(NOW);
    const { FeedTrendingFeedRepositoryImpl } = await import(
      '../../infrastructure/feed-trending-feed.repository.impl'
    );
    const repo = new FeedTrendingFeedRepositoryImpl(db);
    const mine = await repo.listVisible({ now: NOW, excludeUserId: id('USER', 4) });
    const types = mine.map((r) => `${r.entityType}:${r.entityId}`);
    expect(types).not.toContain(`usaha:${USAHA_HOT}`);
    expect(types).not.toContain(`article:${ARTICLE_HOT}`);
    expect(types).not.toContain(`event:${EV_SOON}`);
    // pembaca lain tetap melihat semuanya
    const other = await repo.listVisible({ now: NOW, excludeUserId: id('USER', 1) });
    expect(other.map((r) => `${r.entityType}:${r.entityId}`)).toEqual(
      expect.arrayContaining([`usaha:${USAHA_HOT}`, `article:${ARTICLE_HOT}`, `event:${EV_SOON}`]),
    );
  });

  it('feed: item usaha/artikel/acara lengkap; acara yang sudah lewat dibuang read-time', async () => {
    const db = await run(NOW);
    const { FeedTrendingFeedRepositoryImpl } = await import(
      '../../infrastructure/feed-trending-feed.repository.impl'
    );
    const repo = new FeedTrendingFeedRepositoryImpl(db);

    const rows = await repo.listVisible({ now: NOW });
    const by = Object.fromEntries(rows.map((r) => [r.entityType, r]));
    expect(rows.find((r) => r.entityType === 'usaha' && r.slug === 'warung-w2')).toMatchObject({ slug: 'warung-w2', title: 'Warung W2', previewImageUrl: 'https://cdn.example/u.jpg' });
    expect(by.article).toMatchObject({ slug: 'artikel-w2' });
    expect(by.event).toMatchObject({ slug: 'soon-w2', reason: 'going', previewImageUrl: 'https://cdn.example/p.jpg' });

    // snapshot lama, acara sudah selesai: hilang dari feed tanpa menunggu job berikutnya
    const later = await repo.listVisible({ now: new Date(NOW.getTime() + 10 * DAY) });
    expect(later.map((r) => r.entityType)).not.toContain('event');
  });
});
