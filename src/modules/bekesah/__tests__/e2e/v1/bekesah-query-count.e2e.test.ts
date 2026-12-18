/**
 * Budget query feed following: 1 SELECT (join follow + blok), bukan N+1.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const id = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);

describe.skipIf(!hasTestDb)('Bekesah following query budget', () => {
  beforeAll(async () => {
    const { getTestDb, ensureTestDbReady } = await import(
      '@/shared/database/drizzle/test-client'
    );
    const { migrate } = await import('drizzle-orm/libsql/migrator');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { users, userFollows, bekesah } = await import(
      '@/shared/database/drizzle/schema'
    );
    const db = getTestDb();
    await ensureTestDbReady();
    await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
    await truncateAll(db);

    const viewerId = id('01BKVQUERY');
    const authorId = id('01BKAQUERY');
    await db.insert(users).values([
      {
        id: viewerId,
        username: 'bkvquery',
        displayName: 'Viewer',
        email: 'bkvquery@test.com',
        passwordHash: 'x',
      },
      {
        id: authorId,
        username: 'bkaquery',
        displayName: 'Author',
        email: 'bkaquery@test.com',
        passwordHash: 'x',
      },
    ]);
    await db.insert(userFollows).values({
      followerId: viewerId,
      followeeId: authorId,
      notifyBekesah: false,
      createdAt: new Date(),
    });
    await db.insert(bekesah).values({
      id: id('01BKPOSTQUERY'),
      userId: authorId,
      bodyMarkdown: 'Pagi.',
      status: 'published',
      createdAt: new Date(),
    });
  });

  it('list following = 1 query', async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const { BekesahRepositoryImpl } = await import(
      '../../../infrastructure/bekesah.repository.impl'
    );
    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    let queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount += 1;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };
    const spyDb = drizzle(client, { schema });
    const repo = new BekesahRepositoryImpl(spyDb);
    const page = await repo.listFollowing(id('01BKVQUERY'), 20);
    expect(page.items).toHaveLength(1);
    expect(queryCount).toBeLessThanOrEqual(2);
    expect(queryCount).toBe(1);
  });

  it('list comments = 1 query', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { bekesahComments } = await import('@/shared/database/drizzle/schema');
    const db = getTestDb();
    await db.insert(bekesahComments).values({
      id: id('01BKCOMMENTQUERY'),
      bekesahId: id('01BKPOSTQUERY'),
      userId: id('01BKAQUERY'),
      body: 'Halo.',
      status: 'published',
      createdAt: new Date(),
    });

    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const { BekesahCommentRepositoryImpl } = await import(
      '../../../infrastructure/bekesah-comment.repository.impl'
    );
    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    let queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount += 1;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };
    const spyDb = drizzle(client, { schema });
    const repo = new BekesahCommentRepositoryImpl(spyDb);
    const page = await repo.listPublished({
      bekesahId: id('01BKPOSTQUERY'),
      viewerId: id('01BKVQUERY'),
      limit: 20,
    });
    expect(page.items).toHaveLength(1);
    expect(queryCount).toBe(1);
  });
});
