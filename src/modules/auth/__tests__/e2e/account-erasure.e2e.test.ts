import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed?.DATABASE_URL;

/**
 * Hapus akun (Apple 5.1.1(v)): silsilah milik user hilang total, keanggotaan di
 * silsilah orang lain dilepas, blokir dan ikuti dua arah ikut terhapus.
 */
describe.skipIf(!hasTestDb)('AccountErasureRepositoryImpl', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let db: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let schema: any;

  beforeAll(async () => {
    const { getTestDb, ensureTestDbReady } = await import(
      '@/shared/database/drizzle/test-client'
    );
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    schema = await import('@/shared/database/drizzle/schema');
    db = getTestDb();
    await ensureTestDbReady();
    await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
    await truncateAll(db);

    const { users, bjTrees, bjTreeMembers, bjPersons, userBlocks } = schema;
    const now = new Date().toISOString();
    await db.insert(users).values(
      ['u_era_me', 'u_era_other'].map((id) => ({
        id,
        username: id.replace(/_/g, ''),
        displayName: id,
        email: `${id}@test.com`,
        passwordHash: 'bukan-hash-login',
      })),
    );
    await db.insert(bjTrees).values([
      { id: 't_mine', title: 'Milik saya', ownerUserId: 'u_era_me', createdAt: now, updatedAt: now },
      { id: 't_other', title: 'Milik lain', ownerUserId: 'u_era_other', createdAt: now, updatedAt: now },
    ]);
    await db.insert(bjTreeMembers).values([
      { treeId: 't_mine', userId: 'u_era_me', role: 'owner', joinedAt: now },
      { treeId: 't_mine', userId: 'u_era_other', role: 'viewer', joinedAt: now },
      { treeId: 't_other', userId: 'u_era_other', role: 'owner', joinedAt: now },
      { treeId: 't_other', userId: 'u_era_me', role: 'editor', joinedAt: now },
    ]);
    await db.insert(bjPersons).values([
      { id: 'p1', treeId: 't_mine', name: 'Nenek', updatedAt: now, rev: 1 },
      { id: 'p2', treeId: 't_other', name: 'Kakek', updatedAt: now, rev: 1 },
    ]);
    await db.insert(userBlocks).values([
      { blockerId: 'u_era_me', blockedId: 'u_era_other' },
      { blockerId: 'u_era_other', blockedId: 'u_era_me' },
    ]);
    await db.insert(schema.userFollows).values([
      { followerId: 'u_era_me', followeeId: 'u_era_other', notifyBekesah: true },
      { followerId: 'u_era_other', followeeId: 'u_era_me' },
    ]);
  });

  it('hapus silsilah milik, lepas keanggotaan, hapus blokir', async () => {
    const { AccountErasureRepositoryImpl } = await import(
      '@/modules/auth/infrastructure/account-erasure.repository.impl'
    );
    const { bjTrees, bjTreeMembers, bjPersons, userBlocks } = schema;

    const artifacts = await new AccountErasureRepositoryImpl(db).erase('u_era_me');
    expect(artifacts.audioFiles).toEqual([]);

    const trees = await db.select({ id: bjTrees.id }).from(bjTrees);
    expect(trees.map((t: { id: string }) => t.id)).toEqual(['t_other']);
    const persons = await db.select({ id: bjPersons.id }).from(bjPersons);
    expect(persons.map((p: { id: string }) => p.id)).toEqual(['p2']);
    const members = await db
      .select({ treeId: bjTreeMembers.treeId, userId: bjTreeMembers.userId })
      .from(bjTreeMembers);
    expect(members).toEqual([{ treeId: 't_other', userId: 'u_era_other' }]);
    expect(await db.select().from(userBlocks)).toHaveLength(0);
    expect(await db.select().from(schema.userFollows)).toHaveLength(0);
    const [other] = await db
      .select({ id: schema.users.id, deletedAt: schema.users.deletedAt })
      .from(schema.users)
      .where(eq(schema.users.id, 'u_era_other'));
    expect(other.deletedAt).toBeNull();
  });
});
