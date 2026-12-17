import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Hashtag timeline E2E - GET /api/v1/hashtags/:tag/timeline', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    db = getTestDb();
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(db);
    const appModule = await import('@/app');
    app = appModule.app;
  });

  beforeEach(async () => {
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(db);
  });

  it('lists uses for tag and hides blocked author', async () => {
    const schema = await import('@/shared/database/drizzle/schema');
    const {
      users,
      hashtags,
      hashtagUses,
      userBlocks,
    } = schema;

    const authorOk = ulid26('01HTAUTHOROK');
    const authorBlocked = ulid26('01HTAUTHORBL');
    const viewer = ulid26('01HTVIEWER000');
    const tagId = ulid26('01HTTAGGAWAI');
    const useOk = ulid26('01HTUSEOK0000');
    const useBlocked = ulid26('01HTUSEBL0000');
    const now = new Date('2026-12-18T10:00:00.000Z');

    await db.insert(users).values([
      {
        id: authorOk,
        username: 'htagokuser',
        displayName: 'Tag Ok',
        email: 'htagok@test.com',
        passwordHash: 'x',
      },
      {
        id: authorBlocked,
        username: 'htagbluser',
        displayName: 'Tag Bl',
        email: 'htagbl@test.com',
        passwordHash: 'x',
      },
      {
        id: viewer,
        username: 'htagviewer',
        displayName: 'Viewer',
        email: 'htagview@test.com',
        passwordHash: 'x',
      },
    ]);

    await db.insert(hashtags).values({
      id: tagId,
      tag: 'gawai',
      createdAt: now,
    });

    await db.insert(hashtagUses).values([
      {
        id: useOk,
        hashtagId: tagId,
        sourceKind: 'jinye',
        sourceId: ulid26('01HTJINYEOK00'),
        authorId: authorOk,
        createdAt: now,
      },
      {
        id: useBlocked,
        hashtagId: tagId,
        sourceKind: 'jinye',
        sourceId: ulid26('01HTJINYEBL00'),
        authorId: authorBlocked,
        createdAt: new Date(now.getTime() - 1000),
      },
    ]);

    await db.insert(userBlocks).values({
      blockerId: viewer,
      blockedId: authorBlocked,
      createdAt: now,
    });

    const pub = await request('/api/v1/hashtags/gawai/timeline?limit=10');
    expect(pub.status).toBe(200);
    const pubBody = (await pub.json()) as {
      data: { items: Array<{ id: string; author: { id: string } }> };
    };
    expect(pubBody.data.items).toHaveLength(2);

    // Soft auth: mint access via login would be heavy; call use case path
    // through repo with viewer to assert filter (HTTP soft-auth needs token).
    const { HashtagTimelineRepositoryImpl } = await import(
      '@/modules/hashtag/infrastructure/hashtag-timeline.repository.impl'
    );
    const { ListHashtagTimelineUseCase } = await import(
      '@/modules/hashtag/application/list-hashtag-timeline.use-case'
    );
    const uc = new ListHashtagTimelineUseCase(new HashtagTimelineRepositoryImpl(db));
    const filtered = await uc.execute({ tag: 'gawai', viewerId: viewer, limit: 10 });
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0]!.author.id).toBe(authorOk);

    // Blocked tag empty
    await db
      .update(hashtags)
      .set({ blockedAt: now })
      .where(eq(hashtags.id, tagId));
    const blockedTag = await uc.execute({ tag: 'gawai', limit: 10 });
    expect(blockedTag.items).toHaveLength(0);
  });

  it('invalid tag returns empty 200', async () => {
    const res = await request('/api/v1/hashtags/sambas2026/timeline');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { items: unknown[] } };
    expect(body.data.items).toEqual([]);
  });
});
