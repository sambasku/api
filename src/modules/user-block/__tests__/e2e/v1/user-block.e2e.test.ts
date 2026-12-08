/**
 * E2E: user blocks - CRUD + filter komentar kata.
 * Run: DATABASE_URL=file:./test.db pnpm exec vitest run src/modules/user-block/__tests__/e2e
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('User block e2e', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let blockerToken = '';
  let blockerId = '';
  let targetId = '';
  let wordId = '';
  let commentId = '';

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
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const {
      comments,
      languages,
      users,
      words,
    } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    await truncateAll(db);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now().toString(36);
    const blockerEmail = `blockerub${stamp}@test.com`;
    const targetEmail = `targetub${stamp}@test.com`;

    for (const email of [blockerEmail, targetEmail]) {
      await post(
        '/api/v1/auth/register',
        e2eRegisterBody({
          name: email.split('@')[0]!,
          email,
        }),
      );
      await post('/api/v1/auth/verify-email', {
        email,
        code: capturedOtpDisplayCode(),
      });
    }

    const [blocker] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, blockerEmail))
      .limit(1);
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, targetEmail))
      .limit(1);
    blockerId = blocker!.id;
    targetId = target!.id;

    const loginRes = await post('/api/v1/auth/login', {
      email: blockerEmail,
      password: 'Password123',
    });
    const loginBody = (await loginRes.json()) as {
      data: { access_token: string };
    };
    blockerToken = loginBody.data.access_token;

    let languageId = (
      await db.select({ id: languages.id }).from(languages).limit(1)
    )[0]?.id;
    if (!languageId) {
      languageId = ulid26(`01UBLANG${stamp}`);
      await db
        .insert(languages)
        .values({ id: languageId, code: 'sbb', name: 'Sambas' });
    }

    wordId = ulid26(`01UBWORD${stamp}`);
    await db.insert(words).values({
      id: wordId,
      lemma: `ubword${stamp}`,
      languageId,
      status: 'published',
      isVerified: true,
      verifiedAt: new Date(),
      createdBy: blockerId,
      wordType: 'word',
    });

    commentId = ulid26(`01UBCMT${stamp}`);
    await db.insert(comments).values({
      id: commentId,
      wordId,
      userId: targetId,
      body: 'komentar dari target yang akan diblokir',
      status: 'published',
      parentId: null,
    });
  });

  it('POST block → 201, list berisi target', async () => {
    const res = await post(
      '/api/v1/users/me/blocks',
      { user_id: targetId },
      blockerToken,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: { user_id: string };
    };
    expect(body.data.user_id).toBe(targetId);

    const listRes = await get('/api/v1/users/me/blocks', blockerToken);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: Array<{ user_id: string }>;
    };
    expect(listBody.data.some((i) => i.user_id === targetId)).toBe(true);
  });

  it('POST block duplikat → 200 silent', async () => {
    const res = await post(
      '/api/v1/users/me/blocks',
      { user_id: targetId },
      blockerToken,
    );
    expect(res.status).toBe(200);
  });

  it('komentar target hilang dari list untuk blocker', async () => {
    const commentsRes = await get(
      `/api/v1/words/${wordId}/comments`,
      blockerToken,
    );
    expect(commentsRes.status).toBe(200);
    const commentsBody = (await commentsRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(commentsBody.data.some((c) => c.id === commentId)).toBe(false);
  });

  it('unblock → komentar terlihat lagi', async () => {
    const res = await del(`/api/v1/users/me/blocks/${targetId}`, blockerToken);
    expect(res.status).toBe(200);

    const commentsRes = await get(
      `/api/v1/words/${wordId}/comments`,
      blockerToken,
    );
    expect(commentsRes.status).toBe(200);
    const commentsBody = (await commentsRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(commentsBody.data.some((c) => c.id === commentId)).toBe(true);
  });

  it('blokir diri sendiri → 400', async () => {
    const res = await post(
      '/api/v1/users/me/blocks',
      { user_id: blockerId },
      blockerToken,
    );
    expect(res.status).toBe(400);
  });

  it('write-gate + soft-404 diskusi setelah block', async () => {
    const { discussions, users } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { eq } = await import('drizzle-orm');
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const db = getTestDb();

    await post(
      '/api/v1/users/me/blocks',
      { user_id: targetId },
      blockerToken,
    );

    const discussionId = ulid26(`01UBDSC${Date.now().toString(36)}`);
    await db.insert(discussions).values({
      id: discussionId,
      userId: blockerId,
      body: 'diskusi milik blocker untuk uji write-gate',
      images: [],
      status: 'published',
    });

    const [targetUser] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);
    const loginRes = await post('/api/v1/auth/login', {
      email: targetUser!.email,
      password: 'Password123',
    });
    const loginBody = (await loginRes.json()) as {
      data: { access_token: string };
    };
    const targetToken = loginBody.data.access_token;

    const replyRes = await post(
      `/api/v1/discussions/${discussionId}/replies`,
      { body: 'balasan dari yang diblokir' },
      targetToken,
    );
    expect(replyRes.status).toBe(403);
    const replyBody = (await replyRes.json()) as {
      error_code?: string;
      error?: { code?: string; error_code?: string };
    };
    const code =
      replyBody.error_code ??
      replyBody.error?.error_code ??
      replyBody.error?.code;
    expect(code).toBe('BLOCKED_INTERACTION');

    const targetDiscussionId = ulid26(`01UBDST${Date.now().toString(36)}`);
    await db.insert(discussions).values({
      id: targetDiscussionId,
      userId: targetId,
      body: 'diskusi milik target yang diblokir viewer',
      images: [],
      status: 'published',
    });
    const detailRes = await get(
      `/api/v1/discussions/${targetDiscussionId}`,
      blockerToken,
    );
    expect(detailRes.status).toBe(404);
  });
});
