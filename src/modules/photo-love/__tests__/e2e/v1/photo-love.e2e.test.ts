import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const PLACE_ID = ulid26('01T2ELOVEPLACE1');
const PLACE_PHOTO_ID = ulid26('01T2ELOVEIMG1');
const STOCK_PHOTO_ID = ulid26('01T2ELOVEIMG2');

describe.skipIf(!hasTestDb)('Love foto E2E', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let uploaderToken: string;
  let loverToken: string;
  let uploaderId: string;

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  const send = (method: string, path: string, body?: unknown, token?: string) =>
    request(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { users, places, placeImages } = schema;
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    app = (await import('@/app')).app;

    for (const [name, email] of [
      ['loveup', 'love_up@test.com'],
      ['loveme', 'love_me@test.com'],
    ] as const) {
      await send('POST', '/api/v1/auth/register', e2eRegisterBody({ name, email }));
    }
    await db.update(users).set({ emailVerified: true });
    const idOf = async (email: string) =>
      (await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1))[0]!
        .id;
    uploaderId = await idOf('love_up@test.com');
    const adminId = uploaderId;

    const login = async (email: string) =>
      (
        await (
          await send('POST', '/api/v1/auth/login', { email, password: 'Password123' })
        ).json()
      ).data.access_token as string;
    uploaderToken = await login('love_up@test.com');
    loverToken = await login('love_me@test.com');

    await db.insert(places).values({
      id: PLACE_ID,
      slug: 'pantai-uji-love',
      name: 'Pantai Uji Love',
      category: 'pantai',
      shortDescription: 'Pantai untuk uji love foto',
      status: 'published',
      authorId: adminId,
    });
    await db.insert(placeImages).values([
      {
        id: PLACE_PHOTO_ID,
        placeId: PLACE_ID,
        url: 'https://ik.imagekit.io/sambasku/places/love-1.webp',
        attributionJson: JSON.stringify({
          name: 'loveup',
          provider: 'sambasku',
          authorId: uploaderId,
        }),
      },
      {
        id: STOCK_PHOTO_ID,
        placeId: PLACE_ID,
        url: 'https://images.unsplash.com/love-stock',
        attributionJson: JSON.stringify({ name: 'Unsplash', provider: 'unsplash' }),
      },
    ]);
  });

  it('PUT/GET/DELETE love + love-counts', async () => {
    const base = `/api/v1/photos/place/${PLACE_PHOTO_ID}/love`;
    const put = await send('PUT', base, undefined, loverToken);
    expect(put.status).toBe(200);
    const putBody = await put.json();
    expect(putBody.data).toEqual({ count: 1, loved_by_me: true });

    const putAgain = await send('PUT', base, undefined, loverToken);
    expect(putAgain.status).toBe(200);
    expect((await putAgain.json()).data.count).toBe(1);

    const getAnon = await send('GET', base);
    expect(getAnon.status).toBe(200);
    expect((await getAnon.json()).data).toEqual({ count: 1, loved_by_me: false });

    const getMe = await send('GET', base, undefined, loverToken);
    expect((await getMe.json()).data.loved_by_me).toBe(true);

    const counts = await send(
      'GET',
      `/api/v1/photos/love-counts?kind=place&refs=${PLACE_PHOTO_ID},${STOCK_PHOTO_ID}`,
      undefined,
      loverToken,
    );
    expect(counts.status).toBe(200);
    const c = await counts.json();
    expect(c.data.counts[PLACE_PHOTO_ID]).toBe(1);
    expect(c.data.loved_by_me[PLACE_PHOTO_ID]).toBe(true);

    const del = await send('DELETE', base, undefined, loverToken);
    expect(del.status).toBe(200);
    expect((await del.json()).data).toEqual({ count: 0, loved_by_me: false });
  });

  it('stock boleh di-love; anon PUT 401', async () => {
    const stock = `/api/v1/photos/place/${STOCK_PHOTO_ID}/love`;
    const anon = await send('PUT', stock);
    expect(anon.status).toBe(401);

    const ok = await send('PUT', stock, undefined, loverToken);
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.loved_by_me).toBe(true);
  });

  it('foto tidak ada: 404', async () => {
    const missing = ulid26('01T2ELOVEMISS1');
    const r = await send(
      'PUT',
      `/api/v1/photos/place/${missing}/love`,
      undefined,
      loverToken,
    );
    expect(r.status).toBe(404);
  });
});
