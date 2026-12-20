import { describe, expect, it } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/shared/database/drizzle/schema';
import { ForbiddenError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import { noopBejelujorCredentialGate } from '../../application/bejelujor-credential-gate';
import { BejelujorMembersService } from '../../application/bejelujor-members.service';
import { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { BejelujorSyncService } from '../../application/bejelujor-sync.service';
import { snapshotSchema, type SnapshotBody } from '../../domain/ops';

const NOW = '2026-12-04T00:00:00.000Z';

async function setup() {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
  const repo = new BejelujorSyncRepository(db);
  const sync = new BejelujorSyncService({ repo, now: () => NOW });
  const members = new BejelujorMembersService({
    repo,
    credentialGate: noopBejelujorCredentialGate,
    now: () => NOW,
    publicBaseUrl: 'https://sambasku.com',
  });
  return { db, repo, sync, members };
}

function miniTree(): SnapshotBody {
  const treeId = generateId();
  const personId = generateId();
  return snapshotSchema.parse({
    tree: { id: treeId, title: 'Keluarga Undangan' },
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

describe('BejelujorMembersService', () => {
  it('owner buat undangan editor, penerima accept, lalu bisa pull', async () => {
    const { sync, members, repo } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);

    const invite = await members.createInvite('user-owner', body.tree.id, 'editor');
    expect(invite.url).toBe(`https://sambasku.com/bejelujur/invite/${invite.token}`);
    expect(invite.role).toBe('editor');

    const accepted = await members.acceptInvite('user-editor', invite.token);
    expect(accepted).toMatchObject({ tree_id: body.tree.id, role: 'editor' });

    const membership = await repo.findMembership(body.tree.id, 'user-editor');
    expect(membership?.role).toBe('editor');

    const listed = await members.listMembers('user-owner', body.tree.id);
    expect(listed.members.map((m) => m.user_id).sort()).toEqual(['user-editor', 'user-owner']);
  });

  it('setelah acceptInvite, owner tetap role owner dan bisa pull', async () => {
    const { sync, members, repo, db } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);

    const invite = await members.createInvite('user-owner', body.tree.id, 'viewer');
    await members.acceptInvite('user-viewer', invite.token);

    const ownerMembership = await repo.findMembership(body.tree.id, 'user-owner');
    expect(ownerMembership?.role).toBe('owner');

    const tree = await repo.findTree(body.tree.id);
    expect(tree?.ownerUserId).toBe('user-owner');

    const allMembers = await db
      .select()
      .from(schema.bjTreeMembers)
      .where(eq(schema.bjTreeMembers.treeId, body.tree.id));
    expect(allMembers).toHaveLength(2);
    expect(allMembers.find((m) => m.userId === 'user-owner')?.role).toBe('owner');
    expect(allMembers.find((m) => m.userId === 'user-viewer')?.role).toBe('viewer');

    const pull = await sync.pull('user-owner', body.tree.id, 0);
    expect(pull.my_role).toBe('owner');
  });

  it('upsertMember menolak overwrite role owner', async () => {
    const { sync, repo } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);

    await expect(
      repo.upsertMember({
        treeId: body.tree.id,
        userId: 'user-owner',
        role: 'editor',
        invitedBy: 'user-hacker',
        joinedAt: NOW,
      }),
    ).rejects.toMatchObject({ errorCode: 'ALREADY_OWNER' });

    const owner = await repo.findMembership(body.tree.id, 'user-owner');
    expect(owner?.role).toBe('owner');
  });

  it('viewer tidak bisa push; editor bisa', async () => {
    const { sync, members } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'viewer');
    await members.acceptInvite('user-viewer', invite.token);

    await expect(
      sync.push('user-viewer', body.tree.id, {
        ops: [
          {
            op_id: generateId(),
            entity: 'person',
            action: 'upsert',
            id: generateId(),
            base_rev: 1,
            fields: { name: 'X', sex: 'U', is_living: null, notes: null, updated_at: NOW },
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const editorInvite = await members.createInvite('user-owner', body.tree.id, 'editor');
    await members.acceptInvite('user-editor', editorInvite.token);
    const personId = body.persons[0]!.id;
    const pushed = await sync.push('user-editor', body.tree.id, {
      ops: [
        {
          op_id: generateId(),
          entity: 'person',
          action: 'upsert',
          id: personId,
          base_rev: 1,
          fields: { name: 'A diedit editor' },
        },
      ],
    });
    expect(pushed.applied).toHaveLength(1);
    expect(pushed.rejected).toEqual([]);
  });

  it('transferOwnership: editor jadi pemilik, mantan pemilik jadi editor', async () => {
    const { sync, members, repo } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'editor');
    await members.acceptInvite('user-editor', invite.token);

    const result = await members.transferOwnership(
      'user-owner',
      body.tree.id,
      'user-editor',
      {},
    );
    expect(result).toEqual({ new_owner_user_id: 'user-editor', my_role: 'editor' });

    const tree = await repo.findTree(body.tree.id);
    expect(tree?.ownerUserId).toBe('user-editor');

    const former = await repo.findMembership(body.tree.id, 'user-owner');
    const nue = await repo.findMembership(body.tree.id, 'user-editor');
    expect(former?.role).toBe('editor');
    expect(nue?.role).toBe('owner');

    const ownerPull = await sync.pull('user-owner', body.tree.id, 0);
    expect(ownerPull.my_role).toBe('editor');
    const newOwnerPull = await sync.pull('user-editor', body.tree.id, 0);
    expect(newOwnerPull.my_role).toBe('owner');
  });

  it('transferOwnership: viewer bisa jadi pemilik', async () => {
    const { sync, members, repo } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'viewer');
    await members.acceptInvite('user-viewer', invite.token);

    await members.transferOwnership('user-owner', body.tree.id, 'user-viewer', {});
    expect((await repo.findTree(body.tree.id))?.ownerUserId).toBe('user-viewer');
    expect((await repo.findMembership(body.tree.id, 'user-viewer'))?.role).toBe('owner');
  });

  it('transferOwnership: tolak bukan anggota dan diri sendiri', async () => {
    const { sync, members } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);

    await expect(
      members.transferOwnership('user-owner', body.tree.id, 'user-stranger', {}),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      members.transferOwnership('user-owner', body.tree.id, 'user-owner', {}),
    ).rejects.toMatchObject({ errorCode: 'SAME_USER' });
  });

  it('revoke anggota: membership hilang, pull 404', async () => {
    const { sync, members, repo } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'editor');
    await members.acceptInvite('user-editor', invite.token);

    await members.revokeMember('user-owner', body.tree.id, 'user-editor');
    expect(await repo.findMembership(body.tree.id, 'user-editor')).toBeNull();
    await expect(sync.pull('user-editor', body.tree.id, 0)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('undangan kedaluwarsa ditolak', async () => {
    const { db, sync, members } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'editor');
    await db
      .update(schema.bjTreeInvites)
      .set({ expiresAt: '2020-01-01T00:00:00.000Z' })
      .where(eq(schema.bjTreeInvites.token, invite.token));

    await expect(members.acceptInvite('user-late', invite.token)).rejects.toMatchObject({
      errorCode: 'INVITE_EXPIRED',
    });
  });

  it('owner/editor link person ke anggota; 1:1; pull bawa linked_user_id; revoke lepas link', async () => {
    const { sync, members, repo, db } = await setup();
    const personId = generateId();
    const otherId = generateId();
    const body = snapshotSchema.parse({
      tree: { id: generateId(), title: 'Keluarga Link' },
      persons: [
        {
          id: personId,
          name: 'A',
          sex: 'M',
          is_living: null,
          notes: null,
          updated_at: NOW,
        },
        {
          id: otherId,
          name: 'B',
          sex: 'F',
          is_living: null,
          notes: null,
          updated_at: NOW,
        },
      ],
      families: [],
      family_children: [],
      events: [],
    });
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'editor');
    await members.acceptInvite('user-editor', invite.token);

    const linked = await members.linkPerson('user-editor', body.tree.id, personId, 'user-editor');
    expect(linked).toMatchObject({ person_id: personId, user_id: 'user-editor' });
    expect(linked.rev).toBeGreaterThan(1);

    const pulled = await sync.pull('user-owner', body.tree.id, 0);
    expect(pulled.persons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: personId, linked_user_id: 'user-editor' }),
      ]),
    );

    const listed = await members.listMembers('user-owner', body.tree.id);
    const editorRow = listed.members.find((m) => m.user_id === 'user-editor');
    expect(editorRow?.linked_person_id).toBe(personId);

    await expect(
      members.linkPerson('user-owner', body.tree.id, personId, 'user-owner'),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      members.linkPerson('user-owner', body.tree.id, otherId, 'user-editor'),
    ).rejects.toBeInstanceOf(ValidationError);

    await members.unlinkPerson('user-owner', body.tree.id, personId);
    const afterUnlink = await repo.findPerson(body.tree.id, personId);
    expect(afterUnlink?.linkedUserId).toBeNull();

    await members.linkPerson('user-owner', body.tree.id, personId, 'user-editor');
    await members.revokeMember('user-owner', body.tree.id, 'user-editor');
    const afterRevoke = await repo.findPerson(body.tree.id, personId);
    expect(afterRevoke?.linkedUserId).toBeNull();

    // Push nama tidak menimpa link yang sudah di-set ulang.
    await members.acceptInvite(
      'user-editor',
      (await members.createInvite('user-owner', body.tree.id, 'editor')).token,
    );
    const relink = await members.linkPerson('user-owner', body.tree.id, personId, 'user-editor');
    await sync.push('user-owner', body.tree.id, {
      ops: [
        {
          op_id: generateId(),
          entity: 'person',
          action: 'upsert',
          id: personId,
          base_rev: relink.rev,
          fields: { name: 'A diedit' },
        },
      ],
    });
    const [row] = await db
      .select()
      .from(schema.bjPersons)
      .where(eq(schema.bjPersons.id, personId));
    expect(row).toMatchObject({ name: 'A diedit', linkedUserId: 'user-editor' });
  });

  it('viewer tidak bisa link person', async () => {
    const { sync, members } = await setup();
    const body = miniTree();
    await sync.createFromSnapshot('user-owner', body);
    const invite = await members.createInvite('user-owner', body.tree.id, 'viewer');
    await members.acceptInvite('user-viewer', invite.token);
    await expect(
      members.linkPerson('user-viewer', body.tree.id, body.persons[0]!.id, 'user-viewer'),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('undangan by username: pending, accept match, decline, mismatch ditolak', async () => {
    const { db, sync, members } = await setup();
    const ownerId = generateId();
    const inviteeId = generateId();
    const strangerId = generateId();
    await db.insert(schema.users).values([
      {
        id: ownerId,
        email: 'owner-invite@test.com',
        username: 'owner.invite',
        displayName: 'Owner',
      },
      {
        id: inviteeId,
        email: 'invitee@test.com',
        username: 'warga.undang',
        displayName: 'Warga Undang',
      },
      {
        id: strangerId,
        email: 'stranger@test.com',
        username: 'orang.lain',
        displayName: 'Orang Lain',
      },
    ]);
    const body = miniTree();
    await sync.createFromSnapshot(ownerId, body);

    const directed = await members.createInvite(
      ownerId,
      body.tree.id,
      'editor',
      'warga.undang',
    );
    expect(directed.invitee_user_id).toBe(inviteeId);
    expect(directed.url).toContain('/bejelujur/invite/');

    const pending = await members.listPendingInvites(inviteeId);
    expect(pending.invites).toHaveLength(1);
    expect(pending.invites[0]).toMatchObject({
      token: directed.token,
      tree_id: body.tree.id,
      role: 'editor',
    });
    expect(await members.listPendingInvites(strangerId)).toEqual({ invites: [] });

    await expect(
      members.acceptInvite(strangerId, directed.token),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const accepted = await members.acceptInvite(inviteeId, directed.token);
    expect(accepted).toMatchObject({ tree_id: body.tree.id, role: 'editor' });
    expect(await members.listPendingInvites(inviteeId)).toEqual({ invites: [] });

    const body2 = miniTree();
    await sync.createFromSnapshot(ownerId, body2);
    const again = await members.createInvite(ownerId, body2.tree.id, 'viewer', '@warga.undang');
    await members.declineInvite(inviteeId, again.token);
    await expect(members.acceptInvite(inviteeId, again.token)).rejects.toBeInstanceOf(
      NotFoundError,
    );

    // Link terbuka tetap bisa diterima siapa pun.
    const open = await members.createInvite(ownerId, body2.tree.id, 'viewer');
    expect(open.invitee_user_id).toBeNull();
    await members.acceptInvite(strangerId, open.token);
  });
});
