import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Jinye circles query budget', () => {
  let queryCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { sql } = await import('drizzle-orm');
    const schema = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const seedDb = getTestDb();
    await truncateAll(seedDb);
    await seedDb.run(sql`
      CREATE TABLE IF NOT EXISTS jinye_views (
        id text PRIMARY KEY NOT NULL,
        viewer_id text NOT NULL,
        jinye_id text NOT NULL,
        seen_at integer NOT NULL
      )
    `);
    const { users, jinye } = schema;

    await seedDb.insert(users).values([
      {
        id: 'u_circle_owner',
        username: 'ownercircle',
        displayName: 'Owner Circle',
        email: 'ownercircle@test.com',
        passwordHash: 'x',
      },
      {
        id: 'u_circle_a',
        username: 'useraaa',
        displayName: 'User A',
        email: 'usera@test.com',
        passwordHash: 'x',
      },
      {
        id: 'u_circle_b',
        username: 'userbbb',
        displayName: 'User B',
        email: 'userb@test.com',
        passwordHash: 'x',
      },
    ]);

    const now = Date.now();
    await seedDb.insert(jinye).values([
      {
        id: 'j_circle_owner',
        userId: 'u_circle_owner',
        body: 'owner',
        images: [],
        status: 'published',
        createdAt: new Date(now - 1000),
      },
      {
        id: 'j_circle_a',
        userId: 'u_circle_a',
        body: 'a',
        images: [],
        status: 'published',
        createdAt: new Date(now - 2000),
      },
      {
        id: 'j_circle_b',
        userId: 'u_circle_b',
        body: 'b',
        images: [],
        status: 'published',
        createdAt: new Date(now - 3000),
      },
    ]);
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

  it('list circles <= 3 query per request', async () => {
    const { JinyeRepositoryImpl } = await import(
      '@/modules/jinye/infrastructure/jinye.repository.impl'
    );
    const repo = new JinyeRepositoryImpl(db);
    queryCount = 0;
    const out = await repo.listCircles({
      viewerId: 'u_circle_owner',
      limit: 50,
    });
    // Window 24 jam + binding unix: harus dapat ring orang lain (bukan []).
    expect(out.me?.userId).toBe('u_circle_owner');
    expect(out.me?.jinyeId).toBe('j_circle_owner');
    expect(out.items.map((i) => i.jinyeId).sort()).toEqual([
      'j_circle_a',
      'j_circle_b',
    ]);
    expect(queryCount).toBeLessThanOrEqual(3);
  });

  it('guest circles returns published within 24h', async () => {
    const { JinyeRepositoryImpl } = await import(
      '@/modules/jinye/infrastructure/jinye.repository.impl'
    );
    const repo = new JinyeRepositoryImpl(db);
    const out = await repo.listCircles({ viewerId: null, limit: 50 });
    expect(out.me).toBeNull();
    expect(out.items.map((i) => i.jinyeId).sort()).toEqual([
      'j_circle_a',
      'j_circle_b',
      'j_circle_owner',
    ]);
  });
});
