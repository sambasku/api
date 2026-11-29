import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Admin culinary reports route', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken = '';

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
    request(path, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll, reseedTestReferenceData } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    await reseedTestReferenceData(db);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    await post(
      '/api/v1/auth/register',
      e2eRegisterBody({ name: `cadm${stamp}`, email: `cadm${stamp}@test.com` }),
    );
    await post('/api/v1/auth/verify-email', {
      email: `cadm${stamp}@test.com`,
      code: capturedOtpDisplayCode(),
    });
    const [uid] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, `cadm${stamp}@test.com`))
      .limit(1);
    if (uid) {
      await db.insert(schema.userRoles).values({ userId: uid.id, role: 'admin' }).onConflictDoNothing();
    }
    adminToken = (
      await (
        await post('/api/v1/auth/login', {
          email: `cadm${stamp}@test.com`,
          password: 'Password123',
        })
      ).json()
    ).data.access_token;
  });

  it('GET /api/v1/admin/culinary-reports mengembalikan list kosong saat belum ada data', async () => {
    const res = await get('/api/v1/admin/culinary-reports?status=open', adminToken);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body?.success).toBe(true);
    expect(Array.isArray(body?.data?.items)).toBe(true);
    expect(body.data.items).toHaveLength(0);
  });
});
