import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';
import { eq } from 'drizzle-orm';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const DEVICE = '01ARZ3NDEKTSV4RRFFQ69G5FAV';

async function ensureAppEngagementTables() {
  const { getTestClient, ensureTestDbReady } = await import('@/shared/database/drizzle/test-client');
  await ensureTestDbReady();
  const client = getTestClient();
  const probe = await client.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='app_sessions' LIMIT 1",
  );
  if (probe.rows.length > 0) return;
  await client.batch([
    `CREATE TABLE IF NOT EXISTS app_sessions (
      id text PRIMARY KEY NOT NULL,
      user_id text REFERENCES users(id),
      device_id text NOT NULL,
      started_at integer NOT NULL,
      ended_at integer NOT NULL,
      duration_sec integer NOT NULL,
      platform text NOT NULL,
      app_version text,
      app_flavor text,
      date_wib text NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS app_sessions_started_at_idx ON app_sessions (started_at)',
    'CREATE INDEX IF NOT EXISTS app_sessions_user_started_idx ON app_sessions (user_id, started_at)',
    'CREATE INDEX IF NOT EXISTS app_sessions_date_wib_idx ON app_sessions (date_wib)',
    'CREATE INDEX IF NOT EXISTS app_sessions_device_started_idx ON app_sessions (device_id, started_at)',
    `CREATE TABLE IF NOT EXISTS app_engagement_daily (
      date_wib text PRIMARY KEY NOT NULL,
      dau integer DEFAULT 0 NOT NULL,
      sessions integer DEFAULT 0 NOT NULL,
      total_duration_sec integer DEFAULT 0 NOT NULL,
      login_sessions integer DEFAULT 0 NOT NULL,
      anonymous_sessions integer DEFAULT 0 NOT NULL
    )`,
  ]);
}

describe.skipIf(!hasTestDb)('App Engagement E2E', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken: string;
  let contributorToken: string;

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });

  beforeAll(async () => {
    await ensureAppEngagementTables();
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { users, userRoles } = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    for (const [name, email, role] of [
      ['appeadm', `appeadm${stamp}@test.com`, 'admin'],
      ['appekon', `appekon${stamp}@test.com`, 'contributor'],
    ] as const) {
      await request('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify(e2eRegisterBody({ name, email })),
      });
      await request('/api/v1/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email, code: capturedOtpDisplayCode() }),
      });
      const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (row && role !== 'contributor') {
        await db.insert(userRoles).values({ userId: row.id, role }).onConflictDoNothing();
      }
    }

    const login = async (email: string) => {
      const res = await request('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: 'Password123' }),
      });
      return (await res.json()).data.access_token as string;
    };
    adminToken = await login(`appeadm${stamp}@test.com`);
    contributorToken = await login(`appekon${stamp}@test.com`);
  });

  it('POST /app-engagement/sessions tamu + X-Device-Id → 200', async () => {
    const res = await request('/api/v1/app-engagement/sessions', {
      method: 'POST',
      headers: { 'X-Device-Id': DEVICE },
      body: JSON.stringify({
        started_at: new Date(Date.now() - 5 * 60_000).toISOString(),
        ended_at: new Date().toISOString(),
        duration_sec: 300,
        platform: 'android',
        app_version: '1.0.0',
        app_flavor: 'staging',
      }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toHaveLength(26);
  });

  it('POST tanpa X-Device-Id → 400', async () => {
    const res = await request('/api/v1/app-engagement/sessions', {
      method: 'POST',
      body: JSON.stringify({
        started_at: new Date(Date.now() - 5 * 60_000).toISOString(),
        ended_at: new Date().toISOString(),
        duration_sec: 60,
        platform: 'android',
      }),
    });
    expect(res.status).toBe(400);
  });

  it('GET admin/stats → 200 + daily', async () => {
    const res = await request('/api/v1/admin/app-engagement/stats?days=28', {
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.daily.length).toBe(28);
    expect(body.data.summary.total_sessions).toBeGreaterThanOrEqual(1);
  });

  it('GET admin/top-users contributor → 403', async () => {
    const res = await request('/api/v1/admin/app-engagement/top-users?days=28', {
      headers: { authorization: `Bearer ${contributorToken}` },
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error_code: string };
    expect(body.error_code).toBe('FORBIDDEN');
  });

  it('GET admin/top-users → 200 + users sorted', async () => {
    const post = await request('/api/v1/app-engagement/sessions', {
      method: 'POST',
      headers: {
        'X-Device-Id': DEVICE,
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        started_at: new Date(Date.now() - 2 * 60_000).toISOString(),
        ended_at: new Date().toISOString(),
        duration_sec: 120,
        platform: 'android',
        app_version: '1.0.0',
        app_flavor: 'staging',
      }),
    });
    expect(post.status).toBe(200);

    const res = await request(
      '/api/v1/admin/app-engagement/top-users?days=28&sort=sessions&limit=10',
      { headers: { authorization: `Bearer ${adminToken}` } },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { users: Array<{ user_id: string; session_count: number }> };
    };
    expect(body.success).toBe(true);
    expect(body.data.users.length).toBeGreaterThanOrEqual(1);
    expect(body.data.users[0].session_count).toBeGreaterThanOrEqual(1);
  });
});