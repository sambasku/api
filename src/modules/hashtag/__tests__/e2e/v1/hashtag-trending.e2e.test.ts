import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Hashtag trending E2E - GET /api/v1/hashtags/trending', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  const request = (path: string) =>
    app.request(path, {
      headers: { 'content-type': 'application/json' },
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    db = getTestDb();
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(db);
    const appModule = await import('@/app');
    app = appModule.app;
  });

  beforeEach(async () => {
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(db);
  });

  it('snapshot kosong → items []', async () => {
    const res = await request('/api/v1/hashtags/trending');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ success: true, data: { items: [] } });
  });

  it('tag yang lemma-nya berlabel kasar/seksual/diskriminatif disembunyikan', async () => {
    const schema = await import('@/shared/database/drizzle/schema');
    const now = new Date();
    const generation = Math.floor(now.getTime() / 1000);
    const cleanId = ulid26('01HTTRENDCLN00');
    const dirtyId = ulid26('01HTTRENDDRT00');
    const wordId = ulid26('01HTTRENDWRD00');
    const langId = ulid26('01HTTRENDLNG00');

    await db.insert(schema.languages).values({
      id: langId,
      code: 'smb',
      name: 'Sambas',
    });
    await db.insert(schema.hashtags).values([
      { id: cleanId, tag: 'gawai', createdAt: now },
      { id: dirtyId, tag: 'kasarxxx', createdAt: now },
    ]);
    await db.insert(schema.words).values({
      id: wordId,
      languageId: langId,
      lemma: 'kasarxxx',
      status: 'published',
      isVerified: true,
      verifiedAt: now,
      wordType: 'word',
      lemmaAllowsComma: false,
      usageLabels: ['kasar'],
    });
    await db.insert(schema.hashtagTrending).values([
      {
        generation,
        hashtagId: cleanId,
        tag: 'gawai',
        score: 2,
        recentAuthors: 3,
        computedAt: now,
      },
      {
        generation,
        hashtagId: dirtyId,
        tag: 'kasarxxx',
        score: 99,
        recentAuthors: 20,
        computedAt: now,
      },
    ]);

    const res = await request('/api/v1/hashtags/trending?limit=10');
    expect(res.status).toBe(200);
    const body = await res.json();
    const tags = (body.data.items as { tag: string }[]).map((i) => i.tag);
    expect(tags).toContain('gawai');
    expect(tags).not.toContain('kasarxxx');
  });

  it('generation aktif top N, tanpa skor mentah; blocked disembunyikan', async () => {
    const schema = await import('@/shared/database/drizzle/schema');
    const now = new Date();
    const generation = Math.floor(now.getTime() / 1000);
    const openId = ulid26('01HTTRENDOPEN0');
    const blockedId = ulid26('01HTTRENDBLOK0');

    await db.insert(schema.hashtags).values([
      { id: openId, tag: 'gawai', createdAt: now },
      {
        id: blockedId,
        tag: 'kasar',
        createdAt: now,
        blockedAt: now,
      },
    ]);
    await db.insert(schema.hashtagTrending).values([
      {
        generation,
        hashtagId: openId,
        tag: 'gawai',
        score: 9.5,
        recentAuthors: 5,
        computedAt: now,
      },
      {
        generation,
        hashtagId: blockedId,
        tag: 'kasar',
        score: 99,
        recentAuthors: 20,
        computedAt: now,
      },
    ]);

    const res = await request('/api/v1/hashtags/trending?limit=10');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.items).toEqual([{ tag: 'gawai', recent_authors: 5 }]);
    expect(JSON.stringify(body)).not.toContain('score');
  });
});
