import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Avatar change activity visibility (#402)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  let ownerId = 'u_av_owner';
  let publicEventId = '';
  let privateEventId = '';

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { users, activityEvents } = await import('@/shared/database/drizzle/schema');
    const { ActivityEventRepositoryImpl } = await import(
      '@/modules/activity/infrastructure/activity-event.repository.impl'
    );
    const { eq } = await import('drizzle-orm');

    db = getTestDb();
    await truncateAll(db);

    await db.insert(users).values({
      id: ownerId,
      username: 'avatarowner',
      displayName: 'Avatar Owner',
      email: 'avatarowner@test.com',
      passwordHash: 'bukan-hash-login',
    });

    const eventRepo = new ActivityEventRepositoryImpl(db);
    await eventRepo.append({
      kind: 'user_avatar_updated',
      actorId: ownerId,
      targetId: ownerId,
      visibility: 'public',
      occurredAt: new Date(Date.now() - 2000),
    });
    await eventRepo.append({
      kind: 'user_avatar_updated',
      actorId: ownerId,
      targetId: ownerId,
      visibility: 'owner_only',
      occurredAt: new Date(Date.now() - 1000),
    });

    const rows = await db
      .select({ id: activityEvents.id, visibility: activityEvents.visibility })
      .from(activityEvents)
      .where(eq(activityEvents.actorId, ownerId));
    publicEventId = rows.find((r: { visibility: string }) => r.visibility === 'public')?.id ?? '';
    privateEventId =
      rows.find((r: { visibility: string }) => r.visibility === 'owner_only')?.id ?? '';
  });

  it('menyembunyikan event owner_only dari feed beranda publik dan visitor profil, tetapi tetap tampil ke pemilik', async () => {
    const { ActivityEventFeedRepositoryImpl } = await import(
      '@/modules/activity/infrastructure/activity-event-feed.repository.impl'
    );
    const feedRepo = new ActivityEventFeedRepositoryImpl(db);

    const homeItems = await feedRepo.listFeed(20);
    const homeIds = homeItems.map((i) => i.id);
    expect(homeIds).toContain(`avatar_update:${publicEventId}`);
    expect(homeIds).not.toContain(`avatar_update:${privateEventId}`);

    const visitorPage = await feedRepo.listPublicByActor(ownerId, 'merged', 20, undefined, false);
    expect(visitorPage.items.map((i) => i.id)).toContain(publicEventId);
    expect(visitorPage.items.map((i) => i.id)).not.toContain(privateEventId);

    const ownerPage = await feedRepo.listPublicByActor(ownerId, 'merged', 20, undefined, true);
    expect(ownerPage.items.map((i) => i.id)).toContain(publicEventId);
    expect(ownerPage.items.map((i) => i.id)).toContain(privateEventId);
    expect(ownerPage.items.find((i) => i.id === privateEventId)?.visibility).toBe('owner_only');
  });

  it('mengizinkan pemilik mengubah visibilitas dan menolak non-pemilik', async () => {
    const { ActivityEventRepositoryImpl } = await import(
      '@/modules/activity/infrastructure/activity-event.repository.impl'
    );
    const { ActivityEventFeedRepositoryImpl } = await import(
      '@/modules/activity/infrastructure/activity-event-feed.repository.impl'
    );
    const eventRepo = new ActivityEventRepositoryImpl(db);
    const feedRepo = new ActivityEventFeedRepositoryImpl(db);

    const denied = await eventRepo.updateVisibilityByOwner(privateEventId, 'u_other', 'public');
    expect(denied).toBe('forbidden');

    const ok = await eventRepo.updateVisibilityByOwner(privateEventId, ownerId, 'public');
    expect(ok).toBe('updated');

    const visitorPage = await feedRepo.listPublicByActor(ownerId, 'merged', 20, undefined, false);
    expect(visitorPage.items.map((i) => i.id)).toContain(privateEventId);
  });
});
