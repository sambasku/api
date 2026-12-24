import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { e2eRegisterBody } from '@/shared/testing/e2e-auth';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const SMB = ulid26('01STRKLANGSMB');
const IDN = ulid26('01STRKLANGIDN');
const NOMINA = ulid26('01STRKWCNOMINA');
const DAY_MS = 24 * 3600_000;

describe.skipIf(!hasTestDb)('Streak E2E - aktivitas apa pun menyalakan api', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let schema: any;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const send = (method: string, path: string, body?: unknown, token?: string) =>
    app.request(path, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });

  const levelingOf = async (name: string) => {
    const { PublicUserRepositoryImpl } = await import(
      '@/modules/user/infrastructure/public-user.repository.impl'
    );
    const stats = await new PublicUserRepositoryImpl(db).loadStats(ids[name]!);
    return stats.leveling;
  };
  const streakOf = async (name: string): Promise<number> =>
    (await levelingOf(name)).streakDays;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    schema = await import('@/shared/database/drizzle/schema');
    db = getTestDb();
    await truncateAll(db);
    await db.insert(schema.languages).values([
      { id: SMB, code: 'smb', name: 'Sambas' },
      { id: IDN, code: 'id', name: 'Indonesia' },
    ]);
    await db.insert(schema.wordClasses).values({ id: NOMINA, code: 'n', name: 'Nomina' });
    app = (await import('@/app')).app;

    for (const name of ['strkverif', 'strkkontrib', 'strkriwayat']) {
      await send('POST', '/api/v1/auth/register', e2eRegisterBody({ name, email: `${name}@test.com` }));
      const [row] = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, `${name}@test.com`));
      ids[name] = row.id;
    }
    await db.update(schema.users).set({ emailVerified: true });
    await db
      .insert(schema.userRoles)
      .values({ userId: ids.strkverif, role: 'admin' })
      .onConflictDoNothing();
    for (const name of ['strkverif', 'strkkontrib']) {
      const res = await send('POST', '/api/v1/auth/login', {
        email: `${name}@test.com`,
        password: 'Password123',
      });
      tokens[name] = (await res.json()).data.access_token;
    }
  });

  it('login saja belum menyalakan streak', async () => {
    expect(await streakOf('strkverif')).toBe(0);
  });

  it('usulan yang ditolak tetap terhitung, dan yang menolak ikut terhitung', async () => {
    const created = await send(
      'POST',
      '/api/v1/contributions/words',
      {
        language_id: SMB,
        lemma: 'streakkata',
        meanings: [
          {
            word_class_id: NOMINA,
            definition: 'Kata uji streak',
            order_index: 1,
            translations: [
              { language_id: IDN, translation_text: 'uji', translation_type: 'direct' },
            ],
          },
        ],
        word_type: 'word',
        category_ids: [],
        related_words: [],
      },
      tokens.strkkontrib,
    );
    expect(created.status).toBe(201);
    const list = await send(
      'GET',
      '/api/v1/admin/contributions?status=pending&entity_type=word',
      undefined,
      tokens.strkverif,
    );
    const [item] = (await list.json()).data;
    const reject = await send(
      'POST',
      `/api/v1/admin/contributions/${item.id}/reject`,
      { comment: 'uji tolak' },
      tokens.strkverif,
    );
    expect(reject.status).toBe(200);

    const [event] = await db
      .select({ hiddenAt: schema.activityEvents.hiddenAt })
      .from(schema.activityEvents)
      .where(eq(schema.activityEvents.kind, 'contribution_submitted'));
    expect(event.hiddenAt).not.toBeNull();

    // Pencatatan berjalan di latar setelah respons.
    await expect.poll(() => streakOf('strkverif')).toBe(1);
    await db.delete(schema.userActivityDays).where(eq(schema.userActivityDays.userId, ids.strkkontrib));
    expect(await streakOf('strkkontrib')).toBe(1);
  });

  it('riwayat lama: vote, hari tanpa event, dan streak lebih dari 90 hari', async () => {
    const { wibDateKey } = await import('../../../domain/streak');
    const now = Date.now();
    const events = [];
    const days = [];
    for (let i = 0; i < 120; i++) {
      const at = now - i * DAY_MS;
      if (i % 2 === 0) {
        events.push({
          kind: 'vote_meaning',
          actorId: ids.strkriwayat,
          occurredAt: new Date(at),
          hiddenAt: i % 4 === 0 ? new Date(at) : null,
        });
      } else {
        days.push({ userId: ids.strkriwayat, dayKey: wibDateKey(at) });
      }
    }
    await db.insert(schema.activityEvents).values(events);
    await db.insert(schema.userActivityDays).values(days);
    expect(await streakOf('strkriwayat')).toBe(120);
  });

  it('streakActiveToday false kalau terakhir aktif kemarin, true setelah aktif hari ini', async () => {
    const { prevDateKey, wibDateKey } = await import('../../../domain/streak');
    const userId = ids.strkriwayat;
    await db.delete(schema.activityEvents).where(eq(schema.activityEvents.actorId, userId));
    await db.delete(schema.userActivityDays).where(eq(schema.userActivityDays.userId, userId));
    const today = wibDateKey(Date.now());

    await db.insert(schema.userActivityDays).values({ userId, dayKey: prevDateKey(today) });
    expect(await levelingOf('strkriwayat')).toMatchObject({
      streakDays: 1,
      streakActiveToday: false,
    });

    await db.insert(schema.userActivityDays).values({ userId, dayKey: today });
    expect(await levelingOf('strkriwayat')).toMatchObject({
      streakDays: 2,
      streakActiveToday: true,
    });
  });

  it('daftar akun bukan aktivitas', async () => {
    await db
      .delete(schema.activityEvents)
      .where(eq(schema.activityEvents.actorId, ids.strkriwayat));
    await db
      .delete(schema.userActivityDays)
      .where(eq(schema.userActivityDays.userId, ids.strkriwayat));
    await db.insert(schema.activityEvents).values({
      kind: 'user_joined',
      actorId: ids.strkriwayat,
      occurredAt: new Date(),
    });
    expect(await streakOf('strkriwayat')).toBe(0);
  });
});
