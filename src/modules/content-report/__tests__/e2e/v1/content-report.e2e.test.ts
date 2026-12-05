import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';
import { eq } from 'drizzle-orm';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Content report E2E', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let reporterToken: string;
  let authorToken: string;
  let authorId: string;
  let adminToken: string;
  let reportId: string;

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

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { userRoles, users } = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    const authorEmail = `authorcr${stamp}@test.com`;
    const reporterEmail = `reportercr${stamp}@test.com`;
    const adminEmail = `admincr${stamp}@test.com`;

    for (const email of [authorEmail, reporterEmail, adminEmail]) {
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

    const [author] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, authorEmail))
      .limit(1);
    authorId = author!.id;

    const [admin] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1);
    await db.insert(userRoles).values({ userId: admin!.id, role: 'admin' });

    const login = async (email: string) => {
      const res = await post('/api/v1/auth/login', {
        email,
        password: 'Password123',
      });
      const body = (await res.json()) as { data: { access_token: string } };
      return body.data.access_token;
    };
    authorToken = await login(authorEmail);
    reporterToken = await login(reporterEmail);
    adminToken = await login(adminEmail);
  });

  it('other tanpa catatan → 400', async () => {
    const res = await post(
      '/api/v1/content-reports',
      {
        target_type: 'user',
        target_id: authorId,
        reason_code: 'other',
      },
      reporterToken,
    );
    expect(res.status).toBe(400);
  });

  it('laporkan diri sendiri → 400 CANNOT_REPORT_OWN', async () => {
    const res = await post(
      '/api/v1/content-reports',
      {
        target_type: 'user',
        target_id: authorId,
        reason_code: 'spam',
      },
      authorToken,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error_code: string };
    expect(body.error_code).toBe('CANNOT_REPORT_OWN');
  });

  it('target tidak ada → 404', async () => {
    const res = await post(
      '/api/v1/content-reports',
      {
        target_type: 'user',
        target_id: '01JDNOTEXIST00000000000001',
        reason_code: 'spam',
      },
      reporterToken,
    );
    expect(res.status).toBe(404);
  });

  it('laporkan profil → 201 + snapshot; duplikat → 200 id sama', async () => {
    const created = await post(
      '/api/v1/content-reports',
      {
        target_type: 'user',
        target_id: authorId,
        reason_code: 'harassment',
        note: 'uji laporan profil',
      },
      reporterToken,
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: { id: string; status: string; target_type: string };
    };
    expect(createdBody.data.status).toBe('open');
    expect(createdBody.data.target_type).toBe('user');
    reportId = createdBody.data.id;

    const dup = await post(
      '/api/v1/content-reports',
      {
        target_type: 'user',
        target_id: authorId,
        reason_code: 'spam',
      },
      reporterToken,
    );
    expect(dup.status).toBe(200);
    const dupBody = (await dup.json()) as { data: { id: string } };
    expect(dupBody.data.id).toBe(reportId);
  });

  it('voice_participant → 201', async () => {
    // Target user sudah punya open report dari reporter - pakai admin sebagai
    // pelapor baru supaya tidak kena unique open.
    const res = await post(
      '/api/v1/content-reports',
      {
        target_type: 'voice_participant',
        target_id: authorId,
        reason_code: 'inappropriate',
      },
      adminToken,
    );
    expect(res.status).toBe(201);
  });

  it('admin list open berisi snapshot; resolve dismissed', async () => {
    const list = await get('/api/v1/admin/content-reports?status=open', adminToken);
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as {
      data: Array<{
        id: string;
        target_snapshot: { owner_id: string } | null;
      }>;
    };
    const row = listBody.data.find((r) => r.id === reportId);
    expect(row).toBeTruthy();
    expect(row!.target_snapshot?.owner_id).toBe(authorId);

    const resolved = await post(
      `/api/v1/admin/content-reports/${reportId}/resolve`,
      { resolution: 'dismissed', note: 'tidak melanggar' },
      adminToken,
    );
    expect(resolved.status).toBe(200);
    const resolvedBody = (await resolved.json()) as {
      data: { status: string; resolution: string };
    };
    expect(resolvedBody.data.status).toBe('dismissed');
    expect(resolvedBody.data.resolution).toBe('dismissed');
  });
});
