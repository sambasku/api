import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { capturedOtpDisplayCode, e2eRegisterBody} from '@/shared/testing/e2e-auth';
import { eq, sql } from 'drizzle-orm';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const SMB = ulid26('01N2ELANGSMB');
const IDN = ulid26('01N2ELANGIDN');
const NOMINA = ulid26('01N2EWCNOMINA');

function validWordBody(lemma: string) {
  return {
    language_id: SMB,
    lemma,
    word_type: 'word',
    category_ids: [],
    related_words: [],
    meanings: [
      {
        word_class_id: NOMINA,
        definition: `definisi ${lemma}`,
        order_index: 1,
        translations: [
          { language_id: IDN, translation_text: `arti ${lemma}`, translation_type: 'direct' },
        ],
      },
    ],
    status: 'published',
  };
}

describe.skipIf(!hasTestDb)('Notification inbox E2E v1 (23-api-notifications.md)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let adminToken: string;
  let contributorToken: string;
  let otherToken: string;
  let contributorUserId: string;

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
    const { languages, wordClasses, userRoles } = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const db = getTestDb();
    await truncateAll(db);
    await db.insert(languages).values([
      { id: SMB, code: 'smb', name: 'Sambas' },
      { id: IDN, code: 'id', name: 'Indonesia' },
    ]);
    await db.insert(wordClasses).values({ id: NOMINA, code: 'n', name: 'Nomina' });

    const appModule = await import('@/app');
    app = appModule.app;

    const stamp = Date.now();
    for (const [prefix, email, role] of [
      ['adm', `adm${stamp}@test.com`, 'admin'],
      ['kon', `kon${stamp}@test.com`, 'contributor'],
      ['oth', `oth${stamp}@test.com`, 'contributor'],
    ] as const) {
      await post('/api/v1/auth/register', e2eRegisterBody({
          name: `${prefix}${stamp}`,
          email: email,
      }));
      await post('/api/v1/auth/verify-email', { email, code: capturedOtpDisplayCode() });
      if (role !== 'contributor') {
        await db.insert(userRoles).values({ userId: sql`(SELECT id FROM users WHERE email = email)`, role }).onConflictDoNothing();
      }
    }

    const login = async (email: string) =>
      (await (await post('/api/v1/auth/login', { email, password: 'Password123' })).json()).data
        .access_token;
    adminToken = await login(`adm${stamp}@test.com`);
    contributorToken = await login(`kon${stamp}@test.com`);
    otherToken = await login(`oth${stamp}@test.com`);

    const { users } = await import('@/shared/database/drizzle/schema');
    const [contributor] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, `kon${stamp}@test.com`))
      .limit(1);
    contributorUserId = contributor!.id;
  });

  it('approve → inbox kontributor; unread; mark read; orang lain 404', async () => {
    const create = await post('/api/v1/admin/words', validWordBody('makatn-inbox'), contributorToken);
    expect(create.status).toBe(201);
    const { data: created } = await create.json();

    const listAdmin = await get('/api/v1/admin/contributions?status=pending', adminToken);
    const item = (await listAdmin.json()).data.find(
      (c: { entity_id: string }) => c.entity_id === created.word_id,
    );
    expect(item).toBeTruthy();

    expect(
      (await post(`/api/v1/admin/contributions/${item.id}/approve`, { comment: 'ok' }, adminToken))
        .status,
    ).toBe(200);

    const unread = await get('/api/v1/notifications/unread-count', contributorToken);
    expect(unread.status).toBe(200);
    expect((await unread.json()).data.unread_count).toBe(1);

    const list = await get('/api/v1/notifications?limit=20', contributorToken);
    expect(list.status).toBe(200);
    const listBody = await list.json();
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0]).toMatchObject({
      type: 'contribution_approved',
      body_type: 'plain',
      target_kind: 'contribution',
      target_id: item.id,
      action_kind: null,
      action_value: null,
      read_at: null,
    });
    expect(listBody.meta).toMatchObject({ limit: 20, has_more: false });

    const notifId = listBody.data[0].id;
    const stolen = await post(`/api/v1/notifications/${notifId}/read`, {}, otherToken);
    expect(stolen.status).toBe(404);
    expect((await stolen.json()).error_code).toBe('NOTIFICATION_NOT_FOUND');

    const mark = await post(`/api/v1/notifications/${notifId}/read`, {}, contributorToken);
    expect(mark.status).toBe(200);
    expect((await mark.json()).data.already_read).toBe(false);

    const markAgain = await post(`/api/v1/notifications/${notifId}/read`, {}, contributorToken);
    expect(markAgain.status).toBe(200);
    expect((await markAgain.json()).data.already_read).toBe(true);

    const unreadAfter = await get('/api/v1/notifications/unread-count', contributorToken);
    expect((await unreadAfter.json()).data.unread_count).toBe(0);
  });

  it('tanpa token → 401', async () => {
    expect((await get('/api/v1/notifications')).status).toBe(401);
    expect((await get('/api/v1/notifications/unread-count')).status).toBe(401);
  });

  it('unread lama tetap di halaman pertama meski ada banyak read baru (id lebih besar)', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { notifications } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    await db.delete(notifications).where(eq(notifications.userId, contributorUserId));

    const readAt = new Date('2026-01-01T00:00:00.000Z');
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    for (let i = 0; i < 22; i++) {
      const suffix = String(i).padStart(16, '0');
      await db.insert(notifications).values({
        id: `01ZREAD${suffix}`.slice(0, 26),
        userId: contributorUserId,
        type: 'contribution_approved',
        title: 'Sudah dibaca',
        body: 'body',
        targetKind: 'contribution',
        targetId: `01ZTGTR${suffix}`.slice(0, 26),
        readAt,
        createdAt,
      });
    }
    for (let i = 0; i < 2; i++) {
      const suffix = String(i).padStart(15, '0');
      await db.insert(notifications).values({
        id: `01AUNRD${suffix}`.slice(0, 26),
        userId: contributorUserId,
        type: 'contribution_approved',
        title: `Belum dibaca ${i}`,
        body: 'body',
        targetKind: 'contribution',
        targetId: `01ATGTR${suffix}`.slice(0, 26),
        readAt: null,
        createdAt,
      });
    }

    const unreadRes = await get('/api/v1/notifications/unread-count', contributorToken);
    const unreadBody = (await unreadRes.json()) as { data: { unread_count: number } };
    expect(unreadBody.data.unread_count).toBe(2);

    const listRes = await get('/api/v1/notifications?limit=20', contributorToken);
    const listBody = (await listRes.json()) as {
      data: Array<{ id: string; read_at: string | null; title: string }>;
    };
    expect(listBody.data[0]?.read_at).toBeNull();
    expect(listBody.data[1]?.read_at).toBeNull();
    expect(listBody.data.some((row) => row.title.startsWith('Belum dibaca'))).toBe(true);
    expect(
      listBody.data.filter((row) => row.read_at === null).length,
    ).toBeGreaterThanOrEqual(2);
  });
});
