import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

/**
 * Budget subrequest (api#142 #8): getStats dulu ~16 Promise.all execute.
 * Kini 1 db.batch (+ cache hit = 0). Spy di client libsql test DB.
 */
describe.skipIf(!hasTestDb)('Dashboard stats query budget', () => {
  let queryCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;

  beforeAll(async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    await truncateAll(getTestDb());
  });

  beforeEach(async () => {
    const { createClient } = await import('@libsql/client');
    const { drizzle } = await import('drizzle-orm/libsql');
    const schema = await import('@/shared/database/drizzle/schema');
    const client = createClient({ url: process.env.DATABASE_URL! });
    const realExecute = client.execute.bind(client);
    const realBatch = client.batch.bind(client);
    queryCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).execute = async (...args: unknown[]) => {
      queryCount++;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realExecute as any)(...args);
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client as any).batch = async (...args: unknown[]) => {
      queryCount++;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (realBatch as any)(...args);
    };
    db = drizzle(client, { schema });
    const { clearDashboardStatsCache } = await import(
      '@/modules/dashboard/infrastructure/dashboard.repository.impl'
    );
    clearDashboardStatsCache();
  });

  it('getStats cold <= 1 Hrana request (batch)', async () => {
    const { DashboardRepositoryImpl } = await import(
      '@/modules/dashboard/infrastructure/dashboard.repository.impl'
    );
    queryCount = 0;
    const repo = new DashboardRepositoryImpl(db);
    const stats = await repo.getStats(new Date('2026-12-18T06:00:00.000Z'));
    expect(stats.words.total).toBeGreaterThanOrEqual(0);
    expect(queryCount).toBeLessThanOrEqual(1);
  });

  it('getStats warm (TTL) = 0 query', async () => {
    const { DashboardRepositoryImpl } = await import(
      '@/modules/dashboard/infrastructure/dashboard.repository.impl'
    );
    const repo = new DashboardRepositoryImpl(db);
    await repo.getStats(new Date('2026-12-18T06:00:00.000Z'));
    queryCount = 0;
    await repo.getStats(new Date('2026-12-18T06:00:30.000Z'));
    expect(queryCount).toBe(0);
  });
});
