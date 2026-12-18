/**
 * E2E: user follow.
 * Run: DATABASE_URL=file:./test.db pnpm exec vitest run src/modules/user-follow/__tests__/e2e
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { ANONIM_EMAIL, ANONIM_USER_ID, ANONIM_USERNAME } from '@/shared/constants/anonim';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('User follow e2e', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let followerToken = '';
  let followerId = '';
  let followerUsername = '';
  let followeeId = '';
  let followeeUsername = '';
  let extraC = '';
  let extraD = '';

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  const post = (path: string, body: unknown, token?: string) =>
    request(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  const patch = (path: string, body: unknown, token?: string) =>
    request(path, {
      method: 'PATCH',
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
    followerUsername = `fola${stamp}`;
    followeeUsername = `folb${stamp}`;
    const followerEmail = `${followerUsername}@test.com`;
    const followeeEmail = `${followeeUsername}@test.com`;

    for (const [name, email] of [
      [followerUsername, followerEmail],
      [followeeUsername, followeeEmail],
    ] as const) {
      await post('/api/v1/auth/register', e2eRegisterBody({ name, email }));
      await post('/api/v1/auth/verify-email', {
        email,
        code: capturedOtpDisplayCode(),
      });
    }

    const [follower] = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.email, followerEmail))
      .limit(1);
    const [followee] = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.email, followeeEmail))
      .limit(1);
    followerId = follower!.id;
    followerUsername = follower!.username;
    followeeId = followee!.id;
    followeeUsername = followee!.username;

    const loginRes = await post('/api/v1/auth/login', {
      email: followerEmail,
      password: 'Password123',
    });
    const loginBody = (await loginRes.json()) as { data: { access_token: string } };
    followerToken = loginBody.data.access_token;

    extraC = `folc${stamp}`;
    extraD = `fold${stamp}`;
    await db.insert(users).values([
      {
        id: ulid26(`01FOLC${stamp}`),
        username: extraC,
        displayName: extraC,
        email: `${extraC}@test.com`,
        passwordHash: 'bukan-hash-login',
      },
      {
        id: ulid26(`01FOLD${stamp}`),
        username: extraD,
        displayName: extraD,
        email: `${extraD}@test.com`,
        passwordHash: 'bukan-hash-login',
      },
    ]);
    await db
      .insert(users)
      .values({
        id: ANONIM_USER_ID,
        username: ANONIM_USERNAME,
        displayName: ANONIM_USERNAME,
        email: ANONIM_EMAIL,
        passwordHash: 'bukan-hash-login',
      })
      .onConflictDoNothing();
  });

  it('GET profil anonim: is_following false, notify null, hitungan 0', async () => {
    const res = await get(`/api/v1/users/${followeeUsername}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        is_following: boolean;
        followers_count: number;
        following_count: number;
        notify_bekesah: boolean | null;
      };
    };
    expect(body.data.is_following).toBe(false);
    expect(body.data.followers_count).toBe(0);
    expect(body.data.following_count).toBe(0);
    expect(body.data.notify_bekesah).toBeNull();
  });

  it('POST follow → 201 lalu 200, profil viewer terisi', async () => {
    const created = await post(
      `/api/v1/users/${followeeUsername}/follow`,
      {},
      followerToken,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: { user_id: string; notify_bekesah: boolean };
    };
    expect(createdBody.data.user_id).toBe(followeeId);
    expect(createdBody.data.notify_bekesah).toBe(false);

    const again = await post(
      `/api/v1/users/${followeeUsername}/follow`,
      {},
      followerToken,
    );
    expect(again.status).toBe(200);

    const profile = await get(`/api/v1/users/${followeeUsername}`, followerToken);
    const profileBody = (await profile.json()) as {
      data: {
        is_following: boolean;
        followers_count: number;
        following_count: number;
        notify_bekesah: boolean | null;
      };
    };
    expect(profileBody.data.is_following).toBe(true);
    expect(profileBody.data.followers_count).toBe(1);
    expect(profileBody.data.following_count).toBe(0);
    expect(profileBody.data.notify_bekesah).toBe(false);
  });

  it('GET following dan followers', async () => {
    const following = await get(`/api/v1/users/${followerUsername}/following`);
    expect(following.status).toBe(200);
    const followingBody = (await following.json()) as {
      data: Array<{ user_id: string }>;
    };
    expect(followingBody.data.some((row) => row.user_id === followeeId)).toBe(true);

    const followers = await get(`/api/v1/users/${followeeUsername}/followers`);
    expect(followers.status).toBe(200);
    const followersBody = (await followers.json()) as {
      data: Array<{ user_id: string }>;
    };
    expect(followersBody.data.some((row) => row.user_id === followerId)).toBe(true);
  });

  it('PATCH notify_bekesah', async () => {
    const res = await patch(
      `/api/v1/users/${followeeUsername}/follow`,
      { notify_bekesah: true },
      followerToken,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { notify_bekesah: boolean } };
    expect(body.data.notify_bekesah).toBe(true);

    const profile = await get(`/api/v1/users/${followeeUsername}`, followerToken);
    const profileBody = (await profile.json()) as {
      data: { notify_bekesah: boolean | null };
    };
    expect(profileBody.data.notify_bekesah).toBe(true);
  });

  it('DELETE unfollow idempotent, PATCH tanpa follow gagal', async () => {
    const first = await del(`/api/v1/users/${followeeUsername}/follow`, followerToken);
    expect(first.status).toBe(200);
    const second = await del(`/api/v1/users/${followeeUsername}/follow`, followerToken);
    expect(second.status).toBe(200);

    const patchRes = await patch(
      `/api/v1/users/${followeeUsername}/follow`,
      { notify_bekesah: false },
      followerToken,
    );
    expect(patchRes.status).toBe(404);
    const patchBody = (await patchRes.json()) as { error_code: string };
    expect(patchBody.error_code).toBe('NOT_FOLLOWING');

    const profile = await get(`/api/v1/users/${followeeUsername}`, followerToken);
    const profileBody = (await profile.json()) as {
      data: { is_following: boolean; notify_bekesah: boolean | null; followers_count: number };
    };
    expect(profileBody.data.is_following).toBe(false);
    expect(profileBody.data.notify_bekesah).toBeNull();
    expect(profileBody.data.followers_count).toBe(0);
  });

  it('kursor following memotong tiga pengguna', async () => {
    for (const name of [followeeUsername, extraC, extraD]) {
      const res = await post(`/api/v1/users/${name}/follow`, {}, followerToken);
      expect(res.status).toBe(201);
    }

    const ids = new Set<string>();
    let cursor: string | null = null;
    for (let i = 0; i < 4; i++) {
      const path = cursor
        ? `/api/v1/users/${followerUsername}/following?limit=1&cursor=${encodeURIComponent(cursor)}`
        : `/api/v1/users/${followerUsername}/following?limit=1`;
      const res = await get(path);
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        data: Array<{ user_id: string }>;
        meta: { has_more: boolean; next_cursor: string | null };
      };
      expect(body.data).toHaveLength(1);
      ids.add(body.data[0]!.user_id);
      if (!body.meta.has_more) {
        cursor = null;
        break;
      }
      expect(body.meta.next_cursor).toBeTruthy();
      cursor = body.meta.next_cursor;
    }
    expect(ids.size).toBe(3);
    expect(cursor).toBeNull();

    const bad = await get(
      `/api/v1/users/${followerUsername}/following?cursor=bukan-kursor`,
    );
    expect(bad.status).toBe(400);
  });

  it('400 self, 404 hilang, 400 sistem, 401 tanpa token', async () => {
    const selfRes = await post(
      `/api/v1/users/${followerUsername}/follow`,
      {},
      followerToken,
    );
    expect(selfRes.status).toBe(400);
    const selfBody = (await selfRes.json()) as { error_code: string };
    expect(selfBody.error_code).toBe('CANNOT_FOLLOW_SELF');

    const missing = await post('/api/v1/users/tidakada-user/follow', {}, followerToken);
    expect(missing.status).toBe(404);

    const system = await post(
      `/api/v1/users/${ANONIM_USERNAME}/follow`,
      {},
      followerToken,
    );
    expect(system.status).toBe(400);
    const systemBody = (await system.json()) as { error_code: string };
    expect(systemBody.error_code).toBe('CANNOT_FOLLOW_SYSTEM');

    const anon = await post(`/api/v1/users/${followeeUsername}/follow`, {});
    expect(anon.status).toBe(401);
  });

  it('blokir menghapus follow dua arah dan follow berikutnya 403', async () => {
    const { userFollows } = await import('@/shared/database/drizzle/schema');
    await db.insert(userFollows).values({
      followerId: followeeId,
      followeeId: followerId,
    });

    const blockRes = await post(
      '/api/v1/users/me/blocks',
      { user_id: followeeId },
      followerToken,
    );
    expect(blockRes.status).toBe(201);
    const left = await db
      .select({
        followerId: userFollows.followerId,
        followeeId: userFollows.followeeId,
      })
      .from(userFollows);
    const between = left.filter(
      (row: { followerId: string; followeeId: string }) =>
        (row.followerId === followerId && row.followeeId === followeeId) ||
        (row.followerId === followeeId && row.followeeId === followerId),
    );
    expect(between).toHaveLength(0);

    const again = await post(
      `/api/v1/users/${followeeUsername}/follow`,
      {},
      followerToken,
    );
    expect(again.status).toBe(403);
    const body = (await again.json()) as { error_code: string };
    expect(body.error_code).toBe('USER_BLOCKED');
  });
});
