import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { config } from 'dotenv';
import type { Client, InStatement } from '@libsql/client';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

describe.skipIf(!hasTestDb)('Petakate query budget', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let queryCount = 0;
  let client: Client;
  let realExecute: Client['execute'];

  beforeAll(async () => {
    const appModule = await import('@/app');
    app = appModule.app;
    const dbModule = await import('@/shared/database/drizzle/client');
    client = dbModule.client;
    realExecute = client.execute.bind(client);
  });

  beforeEach(() => {
    queryCount = 0;
    // Spy client app (bukan getTestDb) supaya app.request terhitung.
    client.execute = (async (stmt: InStatement) => {
      queryCount += 1;
      return realExecute(stmt);
    }) as Client['execute'];
  });

  afterEach(() => {
    client.execute = realExecute;
  });

  it('GET today seeded ≤3 subrequest', async () => {
    const res = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': 'petakate-qc-device-001' },
    });
    expect(res.status).toBe(200);
    expect(queryCount).toBeLessThanOrEqual(3);
  });
});
