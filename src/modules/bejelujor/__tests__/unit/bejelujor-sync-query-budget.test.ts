import { beforeAll, describe, expect, it } from 'vitest';
import { createClient, type Client } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import * as schema from '@/shared/database/drizzle/schema';
import { generateId } from '@/shared/utils/ulid';
import { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { BejelujorSyncService } from '../../application/bejelujor-sync.service';
import { snapshotSchema, type SyncOp } from '../../domain/ops';

// Anggaran subrequest Worker (join-bukan-n-panggilan): pull <= 2, push <= 3.
// Setiap `client.execute` dan `client.batch` dihitung sebagai satu round trip.
const NOW = '2026-12-03T00:00:00.000Z';
const OWNER = 'user-owner';

let client: Client;
let service: BejelujorSyncService;
let treeId: string;
let personId: string;
let calls: string[] = [];

function countRoundTrips<T>(fn: () => Promise<T>): Promise<{ result: T; roundTrips: number }> {
  calls = [];
  return fn().then((result) => ({ result, roundTrips: calls.length }));
}

beforeAll(async () => {
  client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });

  // Pasang penghitung di instance client: drizzle memanggil method ini saat query jalan.
  const realExecute = client.execute.bind(client);
  const realBatch = client.batch.bind(client);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (client as any).execute = (...args: unknown[]) => {
    calls.push('execute');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (realExecute as any)(...args);
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (client as any).batch = (...args: unknown[]) => {
    calls.push('batch');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (realBatch as any)(...args);
  };

  service = new BejelujorSyncService({ repo: new BejelujorSyncRepository(db), now: () => NOW });
  treeId = generateId();
  personId = generateId();
  await service.createFromSnapshot(
    OWNER,
    snapshotSchema.parse({
      tree: { id: treeId, title: 'Budget' },
      persons: [{ id: personId, name: 'A', sex: 'M', is_living: null, notes: null, updated_at: NOW }],
      families: [],
      family_children: [],
      events: [],
    }),
  );
});

describe('anggaran query sync bejelujor', () => {
  it('pull memakai paling banyak 2 round trip', async () => {
    const { roundTrips } = await countRoundTrips(() => service.pull(OWNER, treeId, 0));
    expect(roundTrips).toBeLessThanOrEqual(2);
  });

  it('push memakai paling banyak 3 round trip saat ada perubahan', async () => {
    const op: SyncOp = {
      op_id: generateId(),
      entity: 'person',
      action: 'upsert',
      id: personId,
      base_rev: 1,
      fields: { name: 'Budget push' },
    };
    const { result, roundTrips } = await countRoundTrips(() =>
      service.push(OWNER, treeId, { ops: [op] }),
    );
    expect(result.rev).toBe(2);
    expect(roundTrips).toBeLessThanOrEqual(3);
  });

  it('push 200 op tetap satu batch baca dan satu batch tulis', async () => {
    const ops: SyncOp[] = Array.from({ length: 200 }, (_, i) => ({
      op_id: generateId(),
      entity: 'event',
      action: 'upsert',
      id: generateId(),
      base_rev: 2,
      fields: { type: 'note', place: `Tempat ${i}` },
    }));
    const { roundTrips } = await countRoundTrips(() => service.push(OWNER, treeId, { ops }));
    expect(roundTrips).toBeLessThanOrEqual(3);
  });
});
