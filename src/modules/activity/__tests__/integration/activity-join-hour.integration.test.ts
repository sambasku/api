import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { wibHour } from '@/modules/app-engagement/domain/wib';
import { ActivityEventRepositoryImpl } from '@/modules/activity/infrastructure/activity-event.repository.impl';
import { ActivityEventFeedRepositoryImpl } from '@/modules/activity/infrastructure/activity-event-feed.repository.impl';
import { ListActivityUseCase } from '@/modules/activity/application/use-cases/list-activity.use-case';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ACTOR = '01JOINHOURACTOR000000001';
const VIEWER = '01JOINHOURVIEWER00000001';
const ID_H14 = '01JOINHOUREVENT000000014';
const ID_H10 = '01JOINHOUREVENT000000010';
const ID_ANN = '01JOINHOUREVENT00000ANN1';

/**
 * Auth + category=all filter jam WIB daftar.
 * Rekomendasi/trending tidak pakai joinHourWib (assert lewat listFeed tanpa jam).
 */
describe.skipIf(!hasTestDb)('activity feed join-hour (integration)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let eventRepo: ActivityEventRepositoryImpl;
  let feedRepo: ActivityEventFeedRepositoryImpl;

  // 14:30 WIB = 07:30 UTC
  const joinAt = new Date('2026-06-15T07:30:00.000Z');
  const hour14 = wibHour(joinAt); // 14
  const atHour14 = new Date('2026-12-18T07:15:00.000Z'); // 14:15 WIB
  const atHour10 = new Date('2026-12-18T03:15:00.000Z'); // 10:15 WIB

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { users, activityEvents } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { truncateAll } = await import(
      '@/shared/database/drizzle/test-utils'
    );
    db = getTestDb();
    await truncateAll(db);

    await db.insert(users).values([
      {
        id: VIEWER,
        username: 'join_hour_viewer',
        displayName: 'Join Hour Viewer',
        email: 'join-hour-viewer@test.com',
        passwordHash: 'x',
        createdAt: joinAt,
      },
      {
        id: ACTOR,
        username: 'join_hour_actor',
        displayName: 'Join Hour Actor',
        email: 'join-hour-actor@test.com',
        passwordHash: 'x',
      },
    ]);

    await db.delete(activityEvents);
    eventRepo = new ActivityEventRepositoryImpl(db);
    feedRepo = new ActivityEventFeedRepositoryImpl(db);

    // user_joined + announcement: tidak butuh JOIN entity (bukan jinye).
    await db.insert(activityEvents).values([
      {
        id: ID_H14,
        kind: 'user_joined',
        actorId: ACTOR,
        targetId: ACTOR,
        occurredAt: atHour14,
        occurredHourWib: 14,
        dedupeKey: 'join_hour:joined:14',
      },
      {
        id: ID_H10,
        kind: 'user_joined',
        actorId: ACTOR,
        targetId: ACTOR,
        occurredAt: atHour10,
        occurredHourWib: 10,
        dedupeKey: 'join_hour:joined:10',
      },
      {
        id: ID_ANN,
        kind: 'announcement',
        actorId: ACTOR,
        targetId: ID_ANN,
        occurredAt: atHour10,
        occurredHourWib: 10,
        dedupeKey: 'join_hour:ann:1',
        payload: JSON.stringify({
          title: 'Luar jam',
          body: 'Pengumuman luar jam daftar',
          bodyType: 'plain',
        }),
      },
    ]);
  });

  it('append menulis occurred_hour_wib sesuai WIB (batas 23/0)', async () => {
    const { activityEvents } = await import(
      '@/shared/database/drizzle/schema'
    );
    const at2359 = new Date('2026-12-18T16:59:00.000Z');
    const at0000 = new Date('2026-12-18T17:00:00.000Z');
    expect(wibHour(at2359)).toBe(23);
    expect(wibHour(at0000)).toBe(0);

    await eventRepo.append({
      kind: 'user_joined',
      actorId: ACTOR,
      targetId: '01JOINHOURAPPEND23',
      dedupeKey: 'join_hour:append:23',
      occurredAt: at2359,
    });
    await eventRepo.append({
      kind: 'user_joined',
      actorId: ACTOR,
      targetId: '01JOINHOURAPPEND00',
      dedupeKey: 'join_hour:append:00',
      occurredAt: at0000,
    });

    const rows = await db
      .select({
        key: activityEvents.dedupeKey,
        hour: activityEvents.occurredHourWib,
      })
      .from(activityEvents)
      .where(
        eq(activityEvents.dedupeKey, 'join_hour:append:23'),
      );
    expect(rows[0]?.hour).toBe(23);

    const [row0] = await db
      .select({ hour: activityEvents.occurredHourWib })
      .from(activityEvents)
      .where(eq(activityEvents.dedupeKey, 'join_hour:append:00'));
    expect(row0?.hour).toBe(0);
  });

  it('listFeed(joinHourWib) hanya jam H + announcement luar jam', async () => {
    const items = await feedRepo.listFeed(
      20,
      undefined,
      undefined,
      null,
      VIEWER,
      hour14,
    );
    const ids = items.map((i) => i.id);
    expect(ids.some((id) => id.includes(ID_H14) || id.endsWith(ID_H14))).toBe(
      true,
    );
    expect(ids.some((id) => id.includes(ID_ANN) || id.endsWith(ID_ANN))).toBe(
      true,
    );
    expect(ids.some((id) => id.includes(ID_H10) || id.endsWith(ID_H10))).toBe(
      false,
    );
  });

  it('listFeed tanpa joinHourWib (tamu / foryou path) tampil semua jam', async () => {
    const items = await feedRepo.listFeed(20, undefined, undefined, null, null);
    const ids = items.map((i) => i.id);
    expect(ids.some((id) => id.includes(ID_H14) || id.endsWith(ID_H14))).toBe(
      true,
    );
    expect(ids.some((id) => id.includes(ID_H10) || id.endsWith(ID_H10))).toBe(
      true,
    );
  });

  it('ListActivityUseCase auth+all set joinHourFiltered dari users.created_at', async () => {
    const page = await new ListActivityUseCase(feedRepo, db).execute({
      limit: 20,
      viewerId: VIEWER,
      excludeUserId: VIEWER,
      category: 'all',
    });
    expect(page.joinHourFiltered).toBe(true);
    expect(page.joinHourWib).toBe(14);
    const ids = page.items.map((i) => i.id);
    expect(ids.some((id) => id.includes(ID_H10) || id.endsWith(ID_H10))).toBe(
      false,
    );
  });

  it('ListActivityUseCase category lain tidak filter jam', async () => {
    const page = await new ListActivityUseCase(feedRepo, db).execute({
      limit: 20,
      viewerId: VIEWER,
      category: 'joined',
    });
    expect(page.joinHourFiltered).toBe(false);
    expect(page.joinHourWib).toBeNull();
  });
});
