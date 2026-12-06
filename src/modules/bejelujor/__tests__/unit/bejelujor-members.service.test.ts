import { describe, expect, it } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/shared/database/drizzle/schema';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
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
});
