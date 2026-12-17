import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Hub search E2E - GET /api/v1/search', () => {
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

  it('q kosong → items []', async () => {
    const res = await request('/api/v1/search?q=');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.items).toEqual([]);
  });

  it('kinds=hashtag → tag prefix', async () => {
    const schema = await import('@/shared/database/drizzle/schema');
    await db.insert(schema.hashtags).values({
      id: ulid26('01HUBETAGGAWAI'),
      tag: 'gawai',
      createdAt: new Date(),
    });

    const res = await request('/api/v1/search?q=%23Gawai&kinds=hashtag&limit=5');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.kinds).toEqual(['hashtag']);
    expect(body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'hashtag', tag: 'gawai' }),
      ]),
    );
  });
});
