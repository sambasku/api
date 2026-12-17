import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const LANG = '01FF_LANG0000000000000001';
const OWNER = '01FF_USER0000000000000001';
const OTHER = '01FF_USER0000000000000002';
const W_OK = '01FF_WORD0000000000000001';
const W_DRAFT = '01FF_WORD0000000000000002';
const W_OWN = '01FF_WORD0000000000000003';
const P_OK = '01FF_PLACE000000000000001';
const C_OK = '01FF_CUISINE00000000000001';
const C_OWN = '01FF_CUISINE00000000000002';
const K_OK = '01FF_KARYA000000000000001';
const K_DRAFT = '01FF_KARYA000000000000002';
const GEN = 1_800_000_000;

describe.skipIf(!hasTestDb)('Chip Rekomendasi: baca trending (#472)', () => {
  let queryCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let spyDb: any;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    await db.insert(schema.languages).values({ id: LANG, code: 'sbb', name: 'Sambas' });
    const user = (id: string, n: string) => ({
      id,
      username: n,
      displayName: n,
      email: `${n}@test.com`,
      passwordHash: 'hash',
    });
    await db.insert(schema.users).values([user(OWNER, 'ffowner1'), user(OTHER, 'ffother1')]);
    const word = (id: string, lemma: string, status: string, by: string) => ({
      id,
      lemma,
      languageId: LANG,
      status,
      createdBy: by,
      wordType: 'word',
    });
    await db.insert(schema.words).values([
      word(W_OK, 'makatn', 'published', OTHER),
      word(W_DRAFT, 'rahsia', 'draft', OTHER),
      word(W_OWN, 'milikku', 'published', OWNER),
    ]);
    await db.insert(schema.places).values({
      id: P_OK,
      slug: 'pantai-ff',
      name: 'Pantai FF',
      category: 'pantai',
      shortDescription: 'tes',
      status: 'published',
    });
    await db.insert(schema.cuisines).values([
      { id: C_OK, slug: 'pulut-ff', name: 'Pulut FF', publishStatus: 'published', authorId: OTHER,
        imagesJson: JSON.stringify([{ url: 'https://cdn.example/pulut.jpg' }]) },
      { id: C_OWN, slug: 'milik-ff', name: 'Milik FF', publishStatus: 'published', authorId: OWNER },
    ]);
    await db.insert(schema.karyas).values([
      { id: K_OK, slug: 'lagu-ff', title: 'Lagu FF', kind: 'music', publishStatus: 'published', coverUrl: 'https://cdn.example/c.jpg' },
      { id: K_DRAFT, slug: 'draf-ff', title: 'Draf FF', kind: 'music', publishStatus: 'draft' },
    ]);
    const t = (type: string, id: string, score: number) => ({
      generation: GEN,
      entityType: type,
      entityId: id,
      reason: 'viewed' as const,
      score,
      computedAt: new Date(),
    });
    await db.insert(schema.feedTrending).values([
      t('word', W_OK, 0.9),
      t('word', W_DRAFT, 0.8),
      t('word', W_OWN, 0.7),
      t('place', P_OK, 0.6),
      t('cuisine', C_OK, 0.5),
      t('cuisine', C_OWN, 0.4),
      t('karya', K_OK, 0.3),
      t('karya', K_DRAFT, 0.2),
    ]);
  });

  beforeEach(async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const client = createClient({ url: process.env.DATABASE_URL! });
    const real = client.execute.bind(client);
    queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount++;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (real as any)(...args);
    };
    spyDb = drizzle(client, { schema });
  });

  const repo = async () => {
    const { FeedTrendingFeedRepositoryImpl } = await import(
      '../../infrastructure/feed-trending-feed.repository.impl'
    );
    return new FeedTrendingFeedRepositoryImpl(spyDb);
  };

  it('draft tersaring, exclude-self bekerja, 1 query', async () => {
    const rows = await (await repo()).listVisible({ excludeUserId: OWNER });
    expect(rows.map((r) => r.entityId).sort()).toEqual([P_OK, W_OK, C_OK, K_OK].sort());
    expect(rows.find((r) => r.entityId === C_OK)?.previewImageUrl).toBe('https://cdn.example/pulut.jpg');
    expect(rows.find((r) => r.entityId === K_OK)?.slug).toBe('lagu-ff');
    expect(queryCount).toBe(1);

    const guest = await (await repo()).listVisible({});
    expect(guest.map((r) => r.entityId)).toContain(W_OWN);
    expect(guest.map((r) => r.entityId)).toContain(C_OWN);
    expect(guest.map((r) => r.entityId)).not.toContain(K_DRAFT);
  });

  it('cursor generation yang sudah di-prune jatuh ke terbaru', async () => {
    const rows = await (await repo()).listVisible({ generation: 42 });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.generation).toBe(GEN);
  });

  it('kill switch fyp_enabled=false = kosong; absen = aktif', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    await db
      .insert(schema.appSettings)
      .values({ key: 'fyp_enabled', value: 'false', type: 'boolean' });
    try {
      expect(await (await repo()).listVisible({})).toEqual([]);
    } finally {
      await db.delete(schema.appSettings).where((await import('drizzle-orm')).eq(schema.appSettings.key, 'fyp_enabled'));
    }
    expect((await (await repo()).listVisible({})).length).toBeGreaterThan(0);
  });

  it('use case penuh <= 3 query per request', async () => {
    const { ListForYouUseCase } = await import('../../application/list-for-you.use-case');
    const { ActivityEventFeedRepositoryImpl } = await import(
      '@/modules/activity/infrastructure/activity-event-feed.repository.impl'
    );
    const uc = new ListForYouUseCase(await repo(), new ActivityEventFeedRepositoryImpl(spyDb));
    queryCount = 0;
    const page = await uc.execute({ limit: 20, excludeUserId: OWNER, viewerId: OWNER });
    expect(page.items.length).toBeGreaterThan(0);
    expect(queryCount).toBeLessThanOrEqual(3);
  });
});
