/**
 * E2E: Bekesah CRUD + following feed.
 * Run: DATABASE_URL=file:./test.db pnpm exec vitest run src/modules/bekesah/__tests__/e2e
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const IMAGE = '![](https://cdn.jsdelivr.net/gh/sambasku/data@main/icon.png)';

describe.skipIf(!hasTestDb)('Bekesah e2e', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let viewerToken = '';
  let viewerId = '';
  let authorToken = '';
  let authorId = '';
  let authorUsername = '';

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  const post = (path: string, body: unknown, token?: string) =>
    request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  const get = (path: string, token?: string) =>
    request(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const del = (path: string, token?: string) =>
    request(path, {
      method: 'DELETE',
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  beforeAll(async () => {
    const { getTestDb, ensureTestDbReady } = await import(
      '@/shared/database/drizzle/test-client'
    );
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { users } = await import('@/shared/database/drizzle/schema');
    db = getTestDb();
    await ensureTestDbReady();
    await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
    await truncateAll(db);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now().toString(36);
    const viewerName = `bkv${stamp}`;
    const authorName = `bka${stamp}`;
    const viewerEmail = `${viewerName}@test.com`;
    const authorEmail = `${authorName}@test.com`;

    for (const [name, email] of [
      [viewerName, viewerEmail],
      [authorName, authorEmail],
    ] as const) {
      await post('/api/v1/auth/register', e2eRegisterBody({ name, email }));
      await post('/api/v1/auth/verify-email', {
        email,
        code: capturedOtpDisplayCode(),
      });
    }

    const [viewer] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, viewerEmail))
      .limit(1);
    const [author] = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.email, authorEmail))
      .limit(1);
    viewerId = viewer!.id;
    authorId = author!.id;
    authorUsername = author!.username;

    const viewerLogin = await post('/api/v1/auth/login', {
      email: viewerEmail,
      password: 'Password123',
    });
    const authorLogin = await post('/api/v1/auth/login', {
      email: authorEmail,
      password: 'Password123',
    });
    const viewerBody = (await viewerLogin.json()) as { data: { access_token: string } };
    const authorBody = (await authorLogin.json()) as { data: { access_token: string } };
    viewerToken = viewerBody.data.access_token;
    authorToken = authorBody.data.access_token;
  });

  it('CRUD, following feed, blok, dan activity', async () => {
    const anonList = await get('/api/v1/bekesah');
    expect(anonList.status).toBe(401);

    const empty = await get('/api/v1/bekesah', viewerToken);
    expect(empty.status).toBe(200);
    const emptyBody = (await empty.json()) as { data: unknown[] };
    expect(emptyBody.data).toEqual([]);

    const heading = await post(
      '/api/v1/bekesah',
      { body_markdown: '# Judul besar' },
      authorToken,
    );
    expect(heading.status).toBe(400);

    const badImage = await post(
      '/api/v1/bekesah',
      { body_markdown: '![](https://evil.example/a.png)' },
      authorToken,
    );
    expect(badImage.status).toBe(400);

    const created = await post(
      '/api/v1/bekesah',
      { body_markdown: 'Pagi di pasar Sambas.' },
      authorToken,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { data: { id: string; body_markdown: string } };
    const textId = createdBody.data.id;

    const beforeFollow = await get('/api/v1/bekesah', viewerToken);
    const beforeBody = (await beforeFollow.json()) as { data: unknown[] };
    expect(beforeBody.data).toEqual([]);

    const follow = await post(`/api/v1/users/${authorUsername}/follow`, {}, viewerToken);
    expect([200, 201]).toContain(follow.status);

    const feed = await get('/api/v1/bekesah?limit=1', viewerToken);
    expect(feed.status).toBe(200);
    const feedBody = (await feed.json()) as {
      data: Array<{ id: string; user_id: string }>;
      meta: { has_more: boolean };
    };
    expect(feedBody.data).toHaveLength(1);
    expect(feedBody.data[0]?.id).toBe(textId);
    expect(feedBody.data[0]?.user_id).toBe(authorId);

    const own = await post(
      '/api/v1/bekesah',
      { lat: 1.36, lng: 109.32, location_label: 'Sambas' },
      viewerToken,
    );
    expect(own.status).toBe(201);
    const afterOwn = await get('/api/v1/bekesah', viewerToken);
    const afterOwnBody = (await afterOwn.json()) as { data: Array<{ user_id: string }> };
    expect(afterOwnBody.data.every((row) => row.user_id !== viewerId)).toBe(true);

    const image = await post('/api/v1/bekesah', { body_markdown: IMAGE }, authorToken);
    expect(image.status).toBe(201);

    const detail = await get(`/api/v1/bekesah/${textId}`);
    expect(detail.status).toBe(200);

    const pub = await get(`/api/v1/users/${authorUsername}/bekesah`);
    const pubBody = (await pub.json()) as { data: Array<{ id: string }> };
    expect(pub.status).toBe(200);
    expect(pubBody.data.some((row) => row.id === textId)).toBe(true);

    const home = await get('/api/v1/activity?limit=50');
    const homeBody = (await home.json()) as {
      data: Array<{ kind: string; target: { type: string } | null }>;
    };
    expect(home.status).toBe(200);
    expect(homeBody.data.some((row) => row.kind === 'bekesah' || row.target?.type === 'bekesah')).toBe(
      false,
    );

    const profile = await get(`/api/v1/users/${authorUsername}/activity`);
    const profileBody = (await profile.json()) as {
      data: { items: Array<{ kind: string; target_type: string | null; word_id: string | null }> };
    };
    expect(profile.status).toBe(200);
    expect(
      profileBody.data.items.some(
        (row) => row.kind === 'bekesah' && row.target_type === 'bekesah' && row.word_id === textId,
      ),
    ).toBe(true);

    const { userBlocks } = await import('@/shared/database/drizzle/schema');
    await db.insert(userBlocks).values({
      blockerId: viewerId,
      blockedId: authorId,
      createdAt: new Date(),
    });
    const blockedFeed = await get('/api/v1/bekesah', viewerToken);
    const blockedBody = (await blockedFeed.json()) as { data: unknown[] };
    expect(blockedBody.data).toEqual([]);
    const blockedDetail = await get(`/api/v1/bekesah/${textId}`, viewerToken);
    expect(blockedDetail.status).toBe(404);

    const notAuthor = await del(`/api/v1/bekesah/${textId}`, viewerToken);
    expect(notAuthor.status).toBe(404);

    const removed = await del(`/api/v1/bekesah/${textId}`, authorToken);
    expect(removed.status).toBe(200);
    const gone = await get(`/api/v1/bekesah/${textId}`);
    expect(gone.status).toBe(404);

    const profileAfter = await get(`/api/v1/users/${authorUsername}/activity`);
    const profileAfterBody = (await profileAfter.json()) as {
      data: { items: Array<{ word_id: string | null }> };
    };
    expect(profileAfterBody.data.items.some((row) => row.word_id === textId)).toBe(false);
  });
});
