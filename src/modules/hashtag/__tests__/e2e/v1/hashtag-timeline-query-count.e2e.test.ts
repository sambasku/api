import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Hashtag timeline query budget', () => {
  let queryCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const seedDb = getTestDb();
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const schema = await import('@/shared/database/drizzle/schema');
    await truncateAll(seedDb);

    const authorId = ulid26('01HTQCAUTHOR0');
    const tagId = ulid26('01HTQCTAG0000');
    const now = Date.now();
    await seedDb.insert(schema.users).values({
      id: authorId,
      username: 'htqcuser',
      displayName: 'HT QC',
      email: 'htqc@test.com',
      passwordHash: 'x',
    });
    await seedDb.insert(schema.hashtags).values({
      id: tagId,
      tag: 'ramai',
      createdAt: new Date(now),
    });
    const rows = Array.from({ length: 15 }, (_, i) => ({
      id: ulid26(`01HTQCUSE${String(i).padStart(3, '0')}`),
      hashtagId: tagId,
      sourceKind: 'jinye' as const,
      sourceId: ulid26(`01HTQCJIN${String(i).padStart(3, '0')}`),
      authorId,
      createdAt: new Date(now - i * 1000),
    }));
    await seedDb.insert(schema.hashtagUses).values(rows);
  });

  beforeEach(async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount++;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };
    db = drizzle(client, { schema });
  });

  it('listTimeline <= 3 execute per page', async () => {
    const { HashtagTimelineRepositoryImpl } = await import(
      '@/modules/hashtag/infrastructure/hashtag-timeline.repository.impl'
    );
    queryCount = 0;
    const repo = new HashtagTimelineRepositoryImpl(db);
    const items = await repo.listTimeline({
      tag: 'ramai',
      viewerId: null,
      limit: 10,
      cursor: null,
    });
    expect(items.length).toBeGreaterThan(0);
    expect(queryCount).toBeLessThanOrEqual(3);
  });
});
