/**
 * E2E: jinye author mutes CRUD.
 * Run: DATABASE_URL=file:./test.db pnpm exec vitest run src/modules/jinye-author-mute/__tests__/e2e
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Jinye author mute e2e', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let muterToken = '';
  let muterId = '';
  let targetId = '';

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
    const { users } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    await truncateAll(db);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now().toString(36);
    const muterEmail = `muterjm${stamp}@test.com`;
    const targetEmail = `targetjm${stamp}@test.com`;

    for (const email of [muterEmail, targetEmail]) {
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

    const [muter] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, muterEmail))
      .limit(1);
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, targetEmail))
      .limit(1);
    muterId = muter!.id;
    targetId = target!.id;

    const loginRes = await post('/api/v1/auth/login', {
      email: muterEmail,
      password: 'Password123',
    });
    const loginBody = (await loginRes.json()) as {
      data: { access_token: string };
    };
    muterToken = loginBody.data.access_token;
  });

  it('POST mute → 201, list berisi target', async () => {
    const res = await post(
      '/api/v1/users/me/jinye-mutes',
      { user_id: targetId },
      muterToken,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { user_id: string } };
    expect(body.data.user_id).toBe(targetId);

    const listRes = await get('/api/v1/users/me/jinye-mutes', muterToken);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: Array<{ user_id: string }>;
    };
    expect(listBody.data.some((i) => i.user_id === targetId)).toBe(true);
  });

  it('POST mute duplikat → 200 silent', async () => {
    const res = await post(
      '/api/v1/users/me/jinye-mutes',
      { user_id: targetId },
      muterToken,
    );
    expect(res.status).toBe(200);
  });

  it('unmute → hilang dari list', async () => {
    const res = await del(
      `/api/v1/users/me/jinye-mutes/${targetId}`,
      muterToken,
    );
    expect(res.status).toBe(200);
    const listRes = await get('/api/v1/users/me/jinye-mutes', muterToken);
    const listBody = (await listRes.json()) as {
      data: Array<{ user_id: string }>;
    };
    expect(listBody.data.some((i) => i.user_id === targetId)).toBe(false);
  });

  it('mute diri sendiri → 400', async () => {
    const res = await post(
      '/api/v1/users/me/jinye-mutes',
      { user_id: muterId },
      muterToken,
    );
    expect(res.status).toBe(400);
  });
});
