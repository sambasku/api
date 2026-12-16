import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import {
  capturedOtpDisplayCode,
  e2eRegisterBody,
} from '@/shared/testing/e2e-auth';
import { eq } from 'drizzle-orm';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Statistic views E2E', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken: string;
  const statId = '01E2STATVIEWENABLED0001';
  const slug = 'stat-view-e2e';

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
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    await post(
      '/api/v1/auth/register',
      e2eRegisterBody({ name: `sadm${stamp}`, email: `sadm${stamp}@test.com` }),
    );
    await post('/api/v1/auth/verify-email', {
      email: `sadm${stamp}@test.com`,
      code: capturedOtpDisplayCode(),
    });
    const [uid] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, `sadm${stamp}@test.com`))
      .limit(1);
    if (uid) {
      await db
        .insert(schema.userRoles)
        .values({ userId: uid.id, role: 'admin' })
        .onConflictDoNothing();
    }
    adminToken = (
      await (
        await post('/api/v1/auth/login', {
          email: `sadm${stamp}@test.com`,
          password: 'Password123',
        })
      ).json()
    ).data.access_token;

    await db.insert(schema.dataProviders).values({
      id: '01E2STATVIEWPROVIDER001',
      name: 'Provider E2E',
      url: 'https://example.com',
    });
    const base = {
      providerId: '01E2STATVIEWPROVIDER001',
      chartType: 'line' as const,
      sourceAdapter: 'opendata_sambas_json',
      sourceUrl: 'https://example.com/data.json',
      titleTemplate: 'T {name}',
      astJson: '{}',
    };
    await db.insert(schema.dataStatistics).values([
      { ...base, id: statId, slug, enabled: 1, metadataTitle: 'Stat E2E' },
      { ...base, id: '01E2STATVIEWDISABLED001', slug: 'stat-view-off', enabled: 0, metadataTitle: 'Off' },
    ]);
  });

  const view = (s: string, headers: Record<string, string> = {}) =>
    request(`/api/v1/statistics/${s}/view`, { method: 'POST', body: '{}', headers });

  it('buka 2x hari sama = 1 unik, 2 total; viewer lain = 2 unik', async () => {
    const a = { 'x-device-id': 'statviewdeviceaaaaa' };
    const b = { 'x-device-id': 'statviewdevicebbbbb' };
    expect((await view(slug, a)).status).toBe(200);
    expect((await view(slug, a)).status).toBe(200);
    expect((await view(slug, b)).status).toBe(200);
    expect((await view('stat-view-off', a)).status).toBe(200);

    const daily = await get('/api/v1/admin/statistics/views/daily?days=7', adminToken);
    expect(daily.status).toBe(200);
    const { data } = await daily.json();
    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({
      statistic_id: statId,
      views: 3,
      unique_viewers: 2,
    });
    expect(data.trend).toHaveLength(1);
    expect(data.trend[0]).toMatchObject({ views: 3, unique: 2 });
  });

  it('admin daily wajib login', async () => {
    expect((await get('/api/v1/admin/statistics/views/daily')).status).toBe(401);
  });
});
