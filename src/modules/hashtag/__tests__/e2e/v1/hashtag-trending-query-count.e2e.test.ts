import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Hashtag trending query budget', () => {
  let queryCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const seedDb = getTestDb();
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const schema = await import('@/shared/database/drizzle/schema');
    await truncateAll(seedDb);

    const tagId = ulid26('01HTQCGTAG000');
    const now = new Date();
    const generation = Math.floor(now.getTime() / 1000);
    await seedDb.insert(schema.hashtags).values({
      id: tagId,
      tag: 'gawai',
      createdAt: now,
    });
    await seedDb.insert(schema.hashtagTrending).values({
      generation,
      hashtagId: tagId,
      tag: 'gawai',
      score: 1.5,
      recentAuthors: 4,
      computedAt: now,
    });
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

  it('listActive <= 3 execute', async () => {
    const { HashtagTrendingRepositoryImpl } = await import(
      '@/modules/hashtag/infrastructure/hashtag-trending.repository.impl'
    );
    queryCount = 0;
    const repo = new HashtagTrendingRepositoryImpl(db);
    const items = await repo.listActive(10);
    expect(items.some((i) => i.tag === 'gawai')).toBe(true);
    expect(queryCount).toBeLessThanOrEqual(3);
  });
});
