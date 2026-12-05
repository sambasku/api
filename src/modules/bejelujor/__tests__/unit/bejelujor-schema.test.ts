import { describe, expect, it } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import * as schema from '@/shared/database/drizzle/schema';

const MIGRATIONS = 'src/shared/database/drizzle/migrations';

async function migratedDb() {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return { client, db };
}

describe('skema bj_* (migrasi 0227)', () => {
  it('membuat semua tabel silsilah online', async () => {
    const { client } = await migratedDb();
    const rows = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'bj_%' ORDER BY name",
    );
    expect(rows.rows.map((r) => r.name)).toEqual([
      'bj_applied_ops',
      'bj_asset_purge_queue',
      'bj_clans',
      'bj_events',
      'bj_families',
      'bj_family_children',
      'bj_history',
      'bj_person_appellations',
      'bj_person_clans',
      'bj_person_titles',
      'bj_persons',
      'bj_places',
      'bj_public_shares',
      'bj_tree_invites',
      'bj_tree_members',
      'bj_trees',
    ]);
  }, 60_000);

  it('menolak orang yang tree_id-nya tidak ada (FK aktif)', async () => {
    const { db } = await migratedDb();
    await expect(
      db.insert(schema.bjPersons).values({
        id: '01BJTEST00000000000000001',
        treeId: '01BJTREE_TIDAK_ADA_00000001',
        sex: 'U',
        updatedAt: '2026-12-03T00:00:00.000Z',
        rev: 1,
      }),
    ).rejects.toThrow();
  }, 60_000);

  it('id orang yang sama boleh ada di dua silsilah berbeda (PK komposit)', async () => {
    const { db } = await migratedDb();
    const now = '2026-12-03T00:00:00.000Z';
    await db.insert(schema.bjTrees).values([
      { id: '01BJTREE_A00000000000000001', title: 'A', ownerUserId: 'u1', rev: 0, createdAt: now, updatedAt: now },
      { id: '01BJTREE_B00000000000000001', title: 'B', ownerUserId: 'u1', rev: 0, createdAt: now, updatedAt: now },
    ]);
    const person = { id: '01BJPERSON00000000000001', sex: 'M' as const, updatedAt: now, rev: 1 };
    await db.insert(schema.bjPersons).values([
      { ...person, treeId: '01BJTREE_A00000000000000001' },
      { ...person, treeId: '01BJTREE_B00000000000000001' },
    ]);
    const count = await db.select().from(schema.bjPersons);
    expect(count).toHaveLength(2);
  }, 60_000);
});
