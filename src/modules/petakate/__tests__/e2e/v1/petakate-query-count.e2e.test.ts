import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Petakate query budget', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let queryCount = 0;

  beforeAll(async () => {
    const appModule = await import('@/app');
    app = appModule.app;
  });

  beforeEach(async () => {
    queryCount = 0;
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const client = getTestDb().$client;
    const realExecute = client.execute.bind(client);
    client.execute = async (stmt: unknown) => {
      queryCount += 1;
      return realExecute(stmt);
    };
  });

  it('GET today seeded ≤3 subrequest', async () => {
    const res = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': 'petakate-qc-device-001' },
    });
    expect(res.status).toBe(200);
    expect(queryCount).toBeLessThanOrEqual(3);
  });
});