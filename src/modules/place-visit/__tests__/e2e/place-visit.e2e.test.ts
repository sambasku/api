import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import {
  capturedOtpDisplayCode,
  e2eRegisterBody,
} from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Place Visit E2E', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken: string;
  let userToken: string;
  let placeId: string;
  let placeSlug: string;

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  const post = (path: string, body?: unknown, token?: string) =>
    request(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  const get = (path: string, token?: string) =>
    request(path, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  const del = (path: string, token?: string) =>
    request(path, {
      method: 'DELETE',
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { regions, userRoles, users } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { truncateAll } = await import(
      '@/shared/database/drizzle/test-utils'
    );
    const db = getTestDb();
    await truncateAll(db);

    const KEC_ID = '01E2PVISITKEC00000000001';
    const VILLAGE_ID = '01E2PVISITDESA000000001';
    await db.insert(regions).values([
      {
        id: KEC_ID,
        slug: 'pemangkat-visit',
        name: 'Pemangkat Visit',
        type: 'kecamatan',
        status: 'published',
      },
      {
        id: VILLAGE_ID,
        slug: 'pemangkat-visit/perapakan',
        name: 'Perapakan Visit',
        type: 'desa',
        parentId: KEC_ID,
        status: 'published',
      },
    ]);

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    await post(
      '/api/v1/auth/register',
      e2eRegisterBody({ name: `admv${stamp}`, email: `admv${stamp}@test.com` }),
    );
    await post('/api/v1/auth/verify-email', {
      email: `admv${stamp}@test.com`,
      code: capturedOtpDisplayCode(),
    });
    const [admin] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, `admv${stamp}@test.com`))
      .limit(1);
    if (admin) {
      await db
        .insert(userRoles)
        .values({ userId: admin.id, role: 'admin' })
        .onConflictDoNothing();
    }
    adminToken = (
      await (
        await post('/api/v1/auth/login', {
          email: `admv${stamp}@test.com`,
          password: 'Password123',
        })
      ).json()
    ).data.access_token as string;

    const uStamp = stamp + 1;
    await post(
      '/api/v1/auth/register',
      e2eRegisterBody({ name: `usrv${uStamp}`, email: `usrv${uStamp}@test.com` }),
    );
    await post('/api/v1/auth/verify-email', {
      email: `usrv${uStamp}@test.com`,
      code: capturedOtpDisplayCode(),
    });
    userToken = (
      await (
        await post('/api/v1/auth/login', {
          email: `usrv${uStamp}@test.com`,
          password: 'Password123',
        })
      ).json()
    ).data.access_token as string;

    placeSlug = `wisata-visit-${stamp}`;
    const created = await (
      await post(
        '/api/v1/admin/places',
        {
          slug: placeSlug,
          name: 'Wisata Visit Test',
          category: 'wisata',
          type: 'alam',
          short_description: 'Untuk e2e singgah',
          region_id: KEC_ID,
          village_id: VILLAGE_ID,
          status: 'published',
        },
        adminToken,
      )
    ).json();
    placeId = created.data.id as string;
  });

  it('mark + detail viewer_visited + unmark', async () => {
    const mark = await post(`/api/v1/places/${placeId}/visits`, undefined, userToken);
    expect(mark.status).toBe(200);
    const marked = (await mark.json()) as {
      data: { viewer_visited: boolean; visit_count: number };
    };
    expect(marked.data.viewer_visited).toBe(true);
    expect(marked.data.visit_count).toBe(1);

    const detail = await get(`/api/v1/places/${placeSlug}`, userToken);
    expect(detail.status).toBe(200);
    const body = (await detail.json()) as {
      data: { viewer_visited: boolean; visit_count: number };
    };
    expect(body.data.viewer_visited).toBe(true);
    expect(body.data.visit_count).toBe(1);

    const unmark = await del(`/api/v1/places/${placeId}/visits`, userToken);
    expect(unmark.status).toBe(200);
    const unmarked = (await unmark.json()) as {
      data: { viewer_visited: boolean; visit_count: number };
    };
    expect(unmarked.data.viewer_visited).toBe(false);
    expect(unmarked.data.visit_count).toBe(0);

    const detail2 = await get(`/api/v1/places/${placeSlug}`, userToken);
    const body2 = (await detail2.json()) as {
      data: { viewer_visited: boolean; visit_count: number };
    };
    expect(body2.data.viewer_visited).toBe(false);
    expect(body2.data.visit_count).toBe(0);
  });
});