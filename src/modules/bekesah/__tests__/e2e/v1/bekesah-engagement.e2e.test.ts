/**
 * E2E: komentar, reaksi, repost Bekesah.
 * Run: DATABASE_URL=file:./test.db pnpm exec vitest run src/modules/bekesah/__tests__/e2e/v1/bekesah-engagement.e2e.test.ts
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Bekesah engagement e2e', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let authorToken = '';
  let authorUsername = '';
  let commenterToken = '';
  let commenterId = '';
  let commenterUsername = '';
  let reposterToken = '';
  let reposterUsername = '';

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
  const put = (path: string, body: unknown, token?: string) =>
    request(path, {
      method: 'PUT',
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
    const people = [
      [`bka${stamp}`, 'author'],
      [`bkc${stamp}`, 'commenter'],
      [`bkr${stamp}`, 'reposter'],
    ] as const;
    for (const [name] of people) {
      const email = `${name}@test.com`;
      await post('/api/v1/auth/register', e2eRegisterBody({ name, email }));
      await post('/api/v1/auth/verify-email', {
        email,
        code: capturedOtpDisplayCode(),
      });
      const login = await post('/api/v1/auth/login', { email, password: 'Password123' });
      const body = (await login.json()) as { data: { access_token: string } };
      const [row] = await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (name.startsWith('bka')) {
        authorToken = body.data.access_token;
        authorUsername = row!.username;
      } else if (name.startsWith('bkc')) {
        commenterToken = body.data.access_token;
        commenterId = row!.id;
        commenterUsername = row!.username;
      } else {
        reposterToken = body.data.access_token;
        reposterUsername = row!.username;
      }
    }
  });

  it('komentar, reaksi, repost, dan visibilitas activity', async () => {
    const created = await post(
      '/api/v1/bekesah',
      { body_markdown: 'Pagi di tepian.' },
      authorToken,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { data: { id: string } };
    const postId = createdBody.data.id;

    const empty = await post(
      `/api/v1/bekesah/${postId}/comments`,
      { body: '   ' },
      commenterToken,
    );
    expect(empty.status).toBe(400);

    const comment = await post(
      `/api/v1/bekesah/${postId}/comments`,
      { body: 'Enak dilihat.' },
      commenterToken,
    );
    expect(comment.status).toBe(201);
    const commentBody = (await comment.json()) as { data: { id: string; body: string } };
    const commentId = commentBody.data.id;
    expect(commentBody.data.body).toBe('Enak dilihat.');

    const listed = await get(`/api/v1/bekesah/${postId}/comments`, commenterToken);
    const listedBody = (await listed.json()) as { data: Array<{ id: string }> };
    expect(listed.status).toBe(200);
    expect(listedBody.data.map((row) => row.id)).toContain(commentId);

    const notOwner = await del(
      `/api/v1/bekesah/${postId}/comments/${commentId}`,
      authorToken,
    );
    expect(notOwner.status).toBe(403);

    const love = await put(
      `/api/v1/bekesah/${postId}/reactions`,
      { kind: 'love' },
      commenterToken,
    );
    expect(love.status).toBe(200);
    const loveBody = (await love.json()) as { data: { total: number; my_kind: string } };
    expect(loveBody.data.total).toBe(1);
    expect(loveBody.data.my_kind).toBe('love');

    const swapped = await put(
      `/api/v1/bekesah/${postId}/reactions`,
      { kind: 'haha' },
      commenterToken,
    );
    const swappedBody = (await swapped.json()) as { data: { total: number; my_kind: string } };
    expect(swappedBody.data.total).toBe(1);
    expect(swappedBody.data.my_kind).toBe('haha');

    const onComment = await put(
      `/api/v1/bekesah/${postId}/comments/${commentId}/reactions`,
      { kind: 'support' },
      authorToken,
    );
    expect(onComment.status).toBe(200);

    const detail = await get(`/api/v1/bekesah/${postId}`);
    const detailBody = (await detail.json()) as {
      data: { comment_count: number; reaction_count: number; repost_count: number };
    };
    expect(detailBody.data.comment_count).toBe(1);
    expect(detailBody.data.reaction_count).toBe(1);
    expect(detailBody.data.repost_count).toBe(0);

    const own = await post(`/api/v1/bekesah/${postId}/repost`, {}, authorToken);
    expect(own.status).toBe(403);

    const repost = await post(`/api/v1/bekesah/${postId}/repost`, {}, reposterToken);
    expect(repost.status).toBe(201);
    const repostBody = (await repost.json()) as {
      data: { id: string; repost_of_id: string; body_markdown: string };
    };
    const repostId = repostBody.data.id;
    expect(repostBody.data.repost_of_id).toBe(postId);
    expect(repostBody.data.body_markdown).toBe('');

    const again = await post(`/api/v1/bekesah/${postId}/repost`, {}, reposterToken);
    expect(again.status).toBe(409);

    const nested = await post(`/api/v1/bekesah/${repostId}/repost`, {}, commenterToken);
    expect(nested.status).toBe(400);

    const afterRepost = await get(`/api/v1/bekesah/${postId}`);
    const afterRepostBody = (await afterRepost.json()) as { data: { repost_count: number } };
    expect(afterRepostBody.data.repost_count).toBe(1);

    const home = await get('/api/v1/activity?limit=50');
    const homeBody = (await home.json()) as {
      data: Array<{ kind: string; target: { type: string } | null }>;
    };
    expect(homeBody.data.some((row) => row.kind === 'bekesah' || row.target?.type === 'bekesah')).toBe(
      false,
    );

    const reposterProfile = await get(`/api/v1/users/${reposterUsername}/activity`);
    const reposterProfileBody = (await reposterProfile.json()) as {
      data: { items: Array<{ kind: string; word_id: string | null; summary: string }> };
    };
    expect(
      reposterProfileBody.data.items.some(
        (row) => row.kind === 'bekesah' && row.word_id === repostId,
      ),
    ).toBe(true);

    const commenterProfile = await get(`/api/v1/users/${commenterUsername}/activity`);
    const commenterProfileBody = (await commenterProfile.json()) as {
      data: { items: Array<{ summary: string; word_id: string | null }> };
    };
    expect(
      commenterProfileBody.data.items.some(
        (row) => row.summary.includes('Enak dilihat') || row.word_id === commentId,
      ),
    ).toBe(false);

    const unrepost = await del(`/api/v1/bekesah/${postId}/repost`, reposterToken);
    expect(unrepost.status).toBe(200);
    const profileAfter = await get(`/api/v1/users/${reposterUsername}/activity`);
    const profileAfterBody = (await profileAfter.json()) as {
      data: { items: Array<{ word_id: string | null }> };
    };
    expect(profileAfterBody.data.items.some((row) => row.word_id === repostId)).toBe(false);

    const removed = await del(
      `/api/v1/bekesah/${postId}/comments/${commentId}`,
      commenterToken,
    );
    expect(removed.status).toBe(200);
    const afterDelete = await get(`/api/v1/bekesah/${postId}`);
    const afterDeleteBody = (await afterDelete.json()) as { data: { comment_count: number } };
    expect(afterDeleteBody.data.comment_count).toBe(0);

    const { userBlocks, users } = await import('@/shared/database/drizzle/schema');
    const [authorRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, authorUsername))
      .limit(1);
    await db.insert(userBlocks).values({
      blockerId: authorRow!.id,
      blockedId: commenterId,
      createdAt: new Date(),
    });
    const blocked = await post(
      `/api/v1/bekesah/${postId}/comments`,
      { body: 'Masih boleh?' },
      commenterToken,
    );
    expect(blocked.status).toBe(403);
  });
});
