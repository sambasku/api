import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { capturedOtpDisplayCode, e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

type Item = {
  action: string;
  action_label: string;
  changes: { field: string; display_old: string; display_new: string }[];
};

describe.skipIf(!hasTestDb)('Riwayat perubahan artikel ensiklopedia', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken: string;

  const call = (method: string, path: string, body?: unknown, token?: string) =>
    app.request(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { users, userRoles } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    await truncateAll(db);
    app = (await import('@/app')).app;

    const stamp = Date.now();
    const email = `artch${stamp}@test.com`;
    await call('POST', '/api/v1/auth/register', e2eRegisterBody({ name: `artch${stamp}`, email }));
    await call('POST', '/api/v1/auth/verify-email', { email, code: capturedOtpDisplayCode() });
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    await db.insert(userRoles).values({ userId: u!.id, role: 'admin' }).onConflictDoNothing();
    const login = (await (
      await call('POST', '/api/v1/auth/login', { email, password: 'Password123' })
    ).json()) as { data: { access_token: string } };
    adminToken = login.data.access_token;

    // Seed migrasi bisa sudah isi kategori; duplikat diabaikan.
    await call(
      'POST',
      '/api/v1/admin/encyclopedia/categories',
      { id: 'sejarah', name: 'Sejarah' },
      adminToken,
    );
  });

  it('buat + ubah artikel → timeline publik; slug salah → 404', async () => {
    const createdRes = await call(
      'POST',
      '/api/v1/admin/encyclopedia/articles',
      {
        title: 'Artikel Riwayat',
        excerpt: 'Ringkasan awal.',
        body_md: '# Awal\n\nIsi.',
        category_id: 'sejarah',
        tags: [],
        status: 'published',
      },
      adminToken,
    );
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as { data: { id: string; slug: string } };
    const { id, slug } = created.data;

    const patchRes = await call(
      'PATCH',
      `/api/v1/admin/encyclopedia/articles/${id}`,
      {
        title: 'Artikel Riwayat Diedit',
        excerpt: 'Ringkasan awal.',
        body_md: '# Awal\n\nIsi.',
        category_id: 'sejarah',
        tags: [],
        change_note: 'Ubah judul',
      },
      adminToken,
    );
    expect(patchRes.status).toBe(200);

    const histRes = await call('GET', `/api/v1/encyclopedia/articles/${slug}/change-history`);
    expect(histRes.status).toBe(200);
    const body = (await histRes.json()) as { data: Item[]; meta: { has_more: boolean } };
    expect(body.data.map((i) => i.action)).toEqual(['update', 'create']);
    expect(body.data[0]!.action_label).toBe('Data diperbarui');
    expect(body.data[0]!.changes).toEqual([
      expect.objectContaining({
        field: 'title',
        display_old: 'Artikel Riwayat',
        display_new: 'Artikel Riwayat Diedit',
      }),
    ]);
    expect(body.data[1]!.changes).toEqual([]);

    expect((await call('GET', '/api/v1/encyclopedia/articles/tidak-ada/change-history')).status).toBe(
      404,
    );
  });
});
