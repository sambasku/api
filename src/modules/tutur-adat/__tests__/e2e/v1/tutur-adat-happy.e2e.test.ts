import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Tutur Adat E2E - happy path', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let verifierToken: string;
  const stamp = Date.now();

  const post = async (path: string, body: unknown, token?: string) =>
    app.request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });

  const get = async (path: string, token?: string) =>
    app.request(path, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { users, userRoles } = await import(
      '@/shared/database/drizzle/schema'
    );
    const db = getTestDb();
    await truncateAll(db);

    const appModule = await import('@/app');
    app = appModule.app;

    await post(
      '/api/v1/auth/register',
      e2eRegisterBody({ name: `vrf${stamp}`, email: `vrf${stamp}@test.com` }),
    );
    await post('/api/v1/auth/verify-email', {
      email: `vrf${stamp}@test.com`,
      code: capturedOtpDisplayCode(),
    });
    const [uid] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, `vrf${stamp}@test.com`))
      .limit(1);
    await db
      .insert(userRoles)
      .values({ userId: uid!.id, role: 'admin' })
      .onConflictDoNothing();
    const login = (await (
      await post('/api/v1/auth/login', {
        email: `vrf${stamp}@test.com`,
        password: 'Password123',
      })
    ).json()) as { data: { access_token: string } };
    verifierToken = login.data.access_token;
  });

  it('list kosong, create admin publish, search FTS', async () => {
    const empty = (await (await get('/api/v1/tutur-adat/entries')).json()) as {
      success: boolean;
      data: { items: unknown[] };
    };
    expect(empty.success).toBe(true);
    expect(empty.data.items).toEqual([]);

    const created = (await (
      await post(
        '/api/v1/admin/tutur-adat/entries',
        {
          title: 'Serapah Padi Test',
          body_md: 'Ini isi serapah tentang padi dan sawah.',
          category_id: 'serapah',
          tags: ['padi'],
          status: 'published',
        },
        verifierToken,
      )
    ).json()) as {
      success: boolean;
      data: { slug: string; title: string; status: string };
    };
    expect(created.success).toBe(true);
    expect(created.data.status).toBe('published');
    expect(created.data.slug).toBeTruthy();

    const detail = (await (
      await get(`/api/v1/tutur-adat/entries/${created.data.slug}`)
    ).json()) as {
      success: boolean;
      data: { title: string; category_id: string };
    };
    expect(detail.success).toBe(true);
    expect(detail.data.title).toBe('Serapah Padi Test');
    expect(detail.data.category_id).toBe('serapah');

    const searchRes = await get('/api/v1/tutur-adat/entries/search?q=padi');
    const search = (await searchRes.json()) as {
      success: boolean;
      data?: { items: Array<{ title: string }> };
      error_code?: string;
      message?: string;
    };
    expect(search).toMatchObject({ success: true });
    expect(search.data?.items.some((item) => item.title.includes('Serapah'))).toBe(
      true,
    );
  });

  it('categories seed tersedia', async () => {
    const cats = (await (await get('/api/v1/tutur-adat/categories')).json()) as {
      success: boolean;
      data: { items: Array<{ id: string }> };
    };
    expect(cats.success).toBe(true);
    expect(cats.data.items.map((c) => c.id)).toEqual([
      'serapah',
      'pantan',
      'punji',
      'syair',
      'lainnya',
    ]);
    expect(cats.data.items.at(-1)?.id).toBe('lainnya');
  });

  it('GET /me/contributions tanpa query tidak 500', async () => {
    const res = await get('/api/v1/tutur-adat/me/contributions', verifierToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { items: unknown[]; next_cursor: string | null; has_more: boolean };
    };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data.items)).toBe(true);
  });

  it('clap + revisi entri (update admin + restore)', async () => {
    const put = async (path: string, body: unknown, token?: string) =>
      app.request(path, {
        method: 'PUT',
        body: JSON.stringify(body),
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      });
    const patch = async (path: string, body: unknown, token?: string) =>
      app.request(path, {
        method: 'PATCH',
        body: JSON.stringify(body),
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      });

    const created = (await (
      await post(
        '/api/v1/admin/tutur-adat/entries',
        {
          title: `Clap Revisi ${stamp}`,
          body_md: 'Isi versi awal untuk uji clap dan revisi.',
          category_id: 'pantan',
          tags: ['uji'],
          status: 'published',
        },
        verifierToken,
      )
    ).json()) as {
      success: boolean;
      data: { id: string; slug: string; title: string };
    };
    expect(created.success).toBe(true);
    const entryId = created.data.id;
    const slug = created.data.slug;

    const clap = (await (
      await put(
        `/api/v1/tutur-adat/entries/${entryId}/claps`,
        { count: 4 },
        verifierToken,
      )
    ).json()) as {
      success: boolean;
      data: { count: number; clap_total: number };
    };
    expect(clap.success).toBe(true);
    expect(clap.data.count).toBe(4);
    expect(clap.data.clap_total).toBe(4);

    const detail = (await (
      await get(`/api/v1/tutur-adat/entries/${slug}`, verifierToken)
    ).json()) as {
      success: boolean;
      data: { clap_total: number; my_clap_count: number | null };
    };
    expect(detail.success).toBe(true);
    expect(detail.data.clap_total).toBe(4);
    expect(detail.data.my_clap_count).toBe(4);

    const zero = (await (
      await put(
        `/api/v1/tutur-adat/entries/${entryId}/claps`,
        { count: 0 },
        verifierToken,
      )
    ).json()) as {
      success: boolean;
      data: { count: number; clap_total: number };
    };
    expect(zero.success).toBe(true);
    expect(zero.data.count).toBe(0);
    expect(zero.data.clap_total).toBe(0);

    const updated = (await (
      await patch(
        `/api/v1/admin/tutur-adat/entries/${entryId}`,
        {
          title: `Clap Revisi ${stamp} v2`,
          body_md: 'Isi versi kedua setelah edit admin.',
          category_id: 'pantan',
          tags: ['uji', 'revisi'],
          change_note: 'Uji snapshot revisi',
        },
        verifierToken,
      )
    ).json()) as {
      success: boolean;
      data: { title: string };
    };
    expect(updated.success).toBe(true);
    expect(updated.data.title).toContain('v2');

    const revisions = (await (
      await get(
        `/api/v1/admin/tutur-adat/entries/${entryId}/revisions`,
        verifierToken,
      )
    ).json()) as {
      success: boolean;
      data: {
        items: Array<{ id: string; title: string; change_note: string | null }>;
      };
    };
    expect(revisions.success).toBe(true);
    expect(revisions.data.items.length).toBeGreaterThanOrEqual(1);
    expect(revisions.data.items[0]?.title).toBe(`Clap Revisi ${stamp}`);
    expect(revisions.data.items[0]?.change_note).toBe('Uji snapshot revisi');

    const revisionId = revisions.data.items[0]!.id;
    const restored = (await (
      await post(
        `/api/v1/admin/tutur-adat/entries/${entryId}/revisions/${revisionId}/restore`,
        {},
        verifierToken,
      )
    ).json()) as {
      success: boolean;
      data: { title: string };
    };
    expect(restored.success).toBe(true);
    expect(restored.data.title).toBe(`Clap Revisi ${stamp}`);
  });
});

