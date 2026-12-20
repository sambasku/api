import { describe, expect, it, vi } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/shared/database/drizzle/schema';
import { generateId } from '@/shared/utils/ulid';
import { noopBejelujorCredentialGate } from '../../application/bejelujor-credential-gate';
import { BejelujorMembersService } from '../../application/bejelujor-members.service';
import { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { BejelujorSyncService } from '../../application/bejelujor-sync.service';
import { snapshotSchema, type SnapshotBody } from '../../domain/ops';

const NOW = '2026-12-04T12:00:00.000Z';

async function setup(opts?: {
  inbox?: { execute: ReturnType<typeof vi.fn> };
  notifyUser?: { execute: ReturnType<typeof vi.fn> };
}) {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
  const repo = new BejelujorSyncRepository(db);
  const inbox = opts?.inbox ?? { execute: vi.fn().mockResolvedValue(undefined) };
  const notifyUser = opts?.notifyUser ?? { execute: vi.fn().mockResolvedValue(undefined) };
  const sync = new BejelujorSyncService({
    repo,
    now: () => NOW,
    inbox: inbox as never,
    notifyUser: notifyUser as never,
  });
  const members = new BejelujorMembersService({
    repo,
    credentialGate: noopBejelujorCredentialGate,
    now: () => NOW,
    publicBaseUrl: 'https://sambasku.com',
    inbox: inbox as never,
    notifyUser: notifyUser as never,
  });
  return { db, client, repo, sync, members, inbox, notifyUser };
}

function miniTree(title = 'Keluarga Uji'): SnapshotBody {
  const treeId = generateId();
  const personId = generateId();
  return snapshotSchema.parse({
    tree: { id: treeId, title },
    persons: [
      {
        id: personId,
        name: 'A',
        sex: 'M',
        is_living: null,
        notes: null,
        updated_at: NOW,
      },
    ],
    families: [],
    family_children: [],
    events: [],
  });
}

describe('Bejelujor lifecycle: hard-delete / fork / notifikasi', () => {
  it('hardDeleteTree menghapus semua tabel bj_* dan antrekan purge aset', async () => {
    const { sync, db, client } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);

    await sync.deleteTree('user-owner', body.tree.id);

    const tables = [
      'bj_trees',
      'bj_tree_members',
      'bj_persons',
      'bj_families',
      'bj_family_children',
      'bj_events',
      'bj_person_appellations',
      'bj_person_clans',
      'bj_person_titles',
      'bj_clans',
      'bj_places',
      'bj_applied_ops',
      'bj_tree_invites',
    ];
    for (const table of tables) {
      const rows = await client.execute(`SELECT COUNT(*) AS n FROM ${table}`);
      expect(Number(rows.rows[0]?.n ?? -1)).toBe(0);
    }

    const purge = await db
      .select()
      .from(schema.bjAssetPurgeQueue)
      .where(eq(schema.bjAssetPurgeQueue.treeId, body.tree.id));
    expect(purge).toHaveLength(1);
    expect(purge[0]?.publicIdPrefix).toBe(`bejelujor/${body.tree.id}/`);
    expect(purge[0]?.purgedAt).toBeNull();
  }, 60_000);

  it('deleteTree memberi notifikasi inbox+push ke anggota lain', async () => {
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const { sync, members } = await setup({ inbox, notifyUser });
    const body = miniTree('Silsilah Bersama');
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'editor');
    await members.acceptInvite('user-editor', invite.token);

    await sync.deleteTree('user-owner', body.tree.id);

    expect(inbox.execute).toHaveBeenCalledTimes(1);
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-editor',
        actorId: 'user-owner',
        type: 'bejelujor_tree_deleted',
        targetKind: 'bejelujor_tree',
        targetId: body.tree.id,
      }),
    );
    expect(notifyUser.execute).toHaveBeenCalledTimes(1);
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-editor',
        actorId: 'user-owner',
      }),
    );
  }, 60_000);

  it('revokeMember memberi notifikasi ke target', async () => {
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const { sync, members } = await setup({ inbox, notifyUser });
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'viewer');
    await members.acceptInvite('user-viewer', invite.token);

    await members.revokeMember('user-owner', body.tree.id, 'user-viewer');

    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-viewer',
        type: 'bejelujor_access_revoked',
        targetKind: 'bejelujor_tree',
      }),
    );
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-viewer' }),
    );
  }, 60_000);

  it('forkTree menghasilkan silsilah baru dengan id berbeda dan pemanggil sebagai owner', async () => {
    const { sync, members, repo, db } = await setup();
    const body = miniTree('Asli');
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'editor');
    await members.acceptInvite('user-editor', invite.token);

    const forked = await sync.forkTree('user-editor', body.tree.id);
    expect(forked.id).not.toBe(body.tree.id);
    expect(forked.rev).toBe(1);

    const membership = await repo.findMembership(forked.id, 'user-editor');
    expect(membership?.role).toBe('owner');

    const sourcePersons = await db
      .select()
      .from(schema.bjPersons)
      .where(eq(schema.bjPersons.treeId, body.tree.id));
    const forkedPersons = await db
      .select()
      .from(schema.bjPersons)
      .where(eq(schema.bjPersons.treeId, forked.id));
    expect(forkedPersons).toHaveLength(sourcePersons.length);
    expect(forkedPersons[0]?.id).not.toBe(sourcePersons[0]?.id);
    expect(forkedPersons[0]?.name).toBe(sourcePersons[0]?.name);

    const treeRow = await db
      .select()
      .from(schema.bjTrees)
      .where(eq(schema.bjTrees.id, forked.id));
    expect(treeRow[0]?.title).toContain('salinan');
    expect(treeRow[0]?.ownerUserId).toBe('user-editor');
  }, 60_000);
});
