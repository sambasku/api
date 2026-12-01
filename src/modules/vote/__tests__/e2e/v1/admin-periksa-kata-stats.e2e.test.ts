import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { e2eRegisterBody } from '@/shared/testing/e2e-auth';
import {
  VOTING_WARGA_DISPLAY_NAME,
  VOTING_WARGA_EMAIL,
  VOTING_WARGA_USER_ID,
  VOTING_WARGA_USERNAME,
} from '@/shared/constants/voting-warga';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed?.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const SMB = ulid26('01U2ELANGSMB');
const IDN = ulid26('01U2ELANGIDN');
const NOMINA = ulid26('01U2EWCWARGA');
const MAKANAN = ulid26('01U2ECATMAKANAN');

function validWordBody(lemma: string) {
  return {
    language_id: SMB,
    lemma,
    meanings: [
      {
        word_class_id: NOMINA,
        definition: 'Makna untuk stats Periksa Kata',
        order_index: 1,
        translations: [{ language_id: IDN, translation_text: 'uji', translation_type: 'direct' }],
      },
    ],
    word_type: 'word',
    category_ids: [MAKANAN],
    related_words: [],
    status: 'published',
  };
}

describe.skipIf(!hasTestDb)('Admin Periksa Kata stats E2E v1', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken: string;
  let editorToken: string;
  let meaningId: string;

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
    const { categories, languages, meanings, userRoles, users, wordClasses } = await import(
      '@/shared/database/drizzle/schema',
    );
    const db = getTestDb();
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(db);

    await db.insert(users).values({
      id: VOTING_WARGA_USER_ID,
      username: VOTING_WARGA_USERNAME,
      displayName: VOTING_WARGA_DISPLAY_NAME,
      email: VOTING_WARGA_EMAIL,
      passwordHash: 'x',
      emailVerified: true,
    });

    await db.insert(languages).values([
      { id: SMB, code: 'smb', name: 'Sambas' },
      { id: IDN, code: 'id', name: 'Indonesia' },
    ]);
    await db.insert(wordClasses).values({ id: NOMINA, code: 'n', name: 'Nomina' });
    await db.insert(categories).values({ id: MAKANAN, name: 'Makanan' });

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    await post('/api/v1/auth/register', e2eRegisterBody({ name: `adm${stamp}`, email: `adm${stamp}@test.com` }));
    await post('/api/v1/auth/register', e2eRegisterBody({ name: `edt${stamp}`, email: `edt${stamp}@test.com` }));
    await db.update(users).set({ emailVerified: true });
    const [adminRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, `adm${stamp}@test.com`))
      .limit(1);
    if (adminRow) {
      await db.insert(userRoles).values({ userId: adminRow.id, role: 'admin' }).onConflictDoNothing();
    }
    const [editorRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, `edt${stamp}@test.com`))
      .limit(1);
    if (editorRow) {
      await db.insert(userRoles).values({ userId: editorRow.id, role: 'editor' }).onConflictDoNothing();
    }

    const login = async (email: string) => {
      const res = await post('/api/v1/auth/login', { email, password: 'Password123' });
      return ((await res.json()) as { data: { access_token: string } }).data.access_token;
    };
    adminToken = await login(`adm${stamp}@test.com`);
    editorToken = await login(`edt${stamp}@test.com`);

    const create = await post('/api/v1/admin/words', validWordBody('lemmawarga'), adminToken);
    const { data } = (await create.json()) as { data: { word_id: string } };

    const detail = await get(`/api/v1/words/${data.word_id}`, adminToken);
    const detailBody = (await detail.json()) as { data: { meanings: { id: string }[] } };
    meaningId = detailBody.data.meanings[0]!.id;

    const verifiedAt = new Date();
    await db
      .update(meanings)
      .set({
        isVerified: true,
        verifiedBy: VOTING_WARGA_USER_ID,
        verifiedAt,
      })
      .where(eq(meanings.id, meaningId));
  });

  it('tanpa token → 401', async () => {
    expect((await get('/api/v1/admin/periksa-kata/stats')).status).toBe(401);
  });

  it('editor → 403', async () => {
    expect((await get('/api/v1/admin/periksa-kata/stats', editorToken)).status).toBe(403);
  });

  it('admin → 200 + minimal 1 makna diverifikasi warga', async () => {
    const res = await get('/api/v1/admin/periksa-kata/stats?days=28', adminToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        days: number;
        summary: { meanings_verified_by_warga: number };
        thresholds: { net_threshold: number };
        daily_verified: { date_wib: string; count: number }[];
        recent_verified: { meaning_id: string; lemma: string }[];
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.days).toBe(28);
    expect(body.data.summary.meanings_verified_by_warga).toBeGreaterThanOrEqual(1);
    expect(body.data.recent_verified.some((r) => r.meaning_id === meaningId)).toBe(true);
    expect(body.data.thresholds.net_threshold).toBeGreaterThan(0);
    expect(body.data.daily_verified).toHaveLength(28);
  });

  it('days invalid → 400', async () => {
    const res = await get('/api/v1/admin/periksa-kata/stats?days=14', adminToken);
    expect(res.status).toBe(400);
  });
});