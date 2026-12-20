import { describe, expect, it } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { and, eq } from 'drizzle-orm';
import * as schema from '@/shared/database/drizzle/schema';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { BejelujorSyncService } from '../../application/bejelujor-sync.service';
import { opsBodySchema, snapshotSchema, type SyncOp } from '../../domain/ops';

const NOW = '2026-12-03T00:00:00.000Z';
const OWNER = 'user-owner';

async function setup() {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
  const repo = new BejelujorSyncRepository(db);
  const service = new BejelujorSyncService({ repo, now: () => NOW });

  const ids = { tree: generateId(), a: generateId(), b: generateId(), x: generateId(), y: generateId(), f1: generateId() };
  await service.createFromSnapshot(
    OWNER,
    snapshotSchema.parse({
      tree: { id: ids.tree, title: 'Uji Push' },
      persons: [
        { id: ids.a, name: 'A', sex: 'M', is_living: null, notes: null, updated_at: NOW },
        { id: ids.b, name: 'B', sex: 'F', is_living: null, notes: null, updated_at: NOW },
        { id: ids.x, name: 'X', sex: 'F', is_living: null, notes: null, updated_at: NOW },
        { id: ids.y, name: 'Y', sex: 'M', is_living: null, notes: null, updated_at: NOW },
      ],
      // F1: A + X punya anak B.
      families: [{ id: ids.f1, partner1_id: ids.a, partner2_id: ids.x, relation_status: null, updated_at: NOW }],
      family_children: [{ family_id: ids.f1, person_id: ids.b, pedigree: 'birth', sort_order: 0 }],
      events: [],
    }),
  );
  return { db, repo, service, ids };
}

function op(partial: Partial<SyncOp> & Pick<SyncOp, 'entity' | 'action'>): SyncOp {
  return { op_id: generateId(), base_rev: 1, ...partial } as SyncOp;
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function personRow({ db }: Ctx, id: string) {
  const [row] = await db.select().from(schema.bjPersons).where(eq(schema.bjPersons.id, id));
  return row!;
}

describe('BejelujorSyncService.push', () => {
  it('patch satu kolom: kolom lain tidak ikut berubah, rev naik satu', async () => {
    const ctx = await setup();
    const { service, ids, db } = ctx;
    await db.update(schema.bjPersons).set({ notes: 'catatan awal' }).where(eq(schema.bjPersons.id, ids.a));

    const res = await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Pak A' } })],
    });

    expect(res.rev).toBe(2);
    expect(res.rejected).toEqual([]);
    const row = await personRow(ctx, ids.a);
    expect(row).toMatchObject({ name: 'Pak A', notes: 'catatan awal', rev: 2, updatedBy: OWNER });
    const [tree] = await db.select().from(schema.bjTrees).where(eq(schema.bjTrees.id, ids.tree));
    expect(tree!.rev).toBe(2);

    const history = await db
      .select()
      .from(schema.bjHistory)
      .where(and(eq(schema.bjHistory.treeId, ids.tree), eq(schema.bjHistory.entityId, ids.a)));
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      entity: 'person',
      op: 'update',
      rev: 2,
      actorUserId: OWNER,
    });
    expect(JSON.parse(history[0]!.beforeJson!).name).toBe('A');
    expect(JSON.parse(history[0]!.afterJson!).name).toBe('Pak A');
  });

  it('delete menulis history op=delete dengan after_json null', async () => {
    const ctx = await setup();
    const { service, ids, db } = ctx;
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'delete', id: ids.y })],
    });
    const history = await db
      .select()
      .from(schema.bjHistory)
      .where(eq(schema.bjHistory.entityId, ids.y));
    expect(history).toHaveLength(1);
    expect(history[0]?.op).toBe('delete');
    expect(history[0]?.afterJson).toBeNull();
    expect(JSON.parse(history[0]!.beforeJson!).name).toBe('Y');
  });

  it('dua op berturut pada orang sama dalam satu push: tidak conflicted palsu', async () => {
    const ctx = await setup();
    const { service, ids } = ctx;
    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({ entity: 'person', action: 'upsert', id: ids.a, base_rev: 1, fields: { name: 'A1' } }),
        op({ entity: 'person', action: 'upsert', id: ids.a, base_rev: 1, fields: { nickname: 'A2' } }),
      ],
    });
    expect(res.rejected).toEqual([]);
    expect(res.conflicted).toEqual([]);
    expect(res.applied).toHaveLength(2);
    const row = await personRow(ctx, ids.a);
    expect(row.name).toBe('A1');
    expect(row.nickname).toBe('A2');
  });

  it('base_rev lama: apply tetap dan conflicted terisi', async () => {
    const ctx = await setup();
    const { service, ids } = ctx;
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Server' } })],
    });
    const stale = op({
      entity: 'person',
      action: 'upsert',
      id: ids.a,
      base_rev: 1,
      fields: { name: 'HP' },
    });
    const res = await service.push(OWNER, ids.tree, { ops: [stale] });
    expect(res.rejected).toEqual([]);
    expect(res.conflicted).toEqual([
      expect.objectContaining({
        entity: 'person',
        id: ids.a,
        mine: { name: 'HP' },
      }),
    ]);
    const row = await personRow(ctx, ids.a);
    expect(row.name).toBe('HP');
  });

  it('listHistory mengembalikan item person terbaru', async () => {
    const ctx = await setup();
    const { service, ids } = ctx;
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'A1' } })],
    });
    const listed = await service.listHistory(OWNER, ids.tree, {
      entity: 'person',
      entity_id: ids.a,
    });
    expect(listed.items.length).toBeGreaterThanOrEqual(1);
    expect(listed.items[0]).toMatchObject({
      entity: 'person',
      entity_id: ids.a,
      op: 'update',
      actor_user_id: OWNER,
    });
  });

  it('dua push ke kolom berbeda orang yang sama: keduanya tersimpan', async () => {
    const ctx = await setup();
    const { service, ids } = ctx;

    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Nama dari HP 1' } })],
    });
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { notes: 'Catatan dari HP 2' } })],
    });

    const row = await personRow(ctx, ids.a);
    expect(row).toMatchObject({ name: 'Nama dari HP 1', notes: 'Catatan dari HP 2' });
  });

  it('op ke orang yang sudah dihapus ditolak ENTITY_DELETED, op lain di batch yang sama tetap masuk', async () => {
    const ctx = await setup();
    const { service, ids } = ctx;
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'delete', id: ids.y })],
    });

    const deletedEdit = op({ entity: 'person', action: 'upsert', id: ids.y, fields: { name: 'Hidup lagi?' } });
    const okEdit = op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'A baru' } });
    const res = await service.push(OWNER, ids.tree, { ops: [deletedEdit, okEdit] });

    expect(res.rejected).toEqual([{ op_id: deletedEdit.op_id, code: 'ENTITY_DELETED' }]);
    expect(res.applied).toEqual([okEdit.op_id]);
    const y = await personRow(ctx, ids.y);
    expect(y.deletedAt).toBe(NOW);
    expect(y.name).toBe('Y');
  });

  it('menolak orang tua yang jadi keturunan anaknya sendiri (siklus) lewat dua op', async () => {
    const ctx = await setup();
    const { service, ids, db } = ctx;
    const f2 = generateId();
    // f2: B + Y sebagai orang tua. Lalu A dijadikan anak f2 -> A jadi anak B, B anak A -> siklus.
    const createF2 = op({ entity: 'family', action: 'upsert', id: f2, fields: { partner1_id: ids.b, partner2_id: ids.y } });
    const linkA = op({ entity: 'family_child', action: 'upsert', family_id: f2, person_id: ids.a, fields: { pedigree: 'birth' } });

    const res = await service.push(OWNER, ids.tree, { ops: [createF2, linkA] });

    expect(res.applied).toEqual([createF2.op_id]);
    expect(res.rejected).toEqual([{ op_id: linkA.op_id, code: 'PARENT_CYCLE' }]);
    const links = await db
      .select()
      .from(schema.bjFamilyChildren)
      .where(and(eq(schema.bjFamilyChildren.familyId, f2), eq(schema.bjFamilyChildren.personId, ids.a)));
    expect(links).toHaveLength(0);
  });

  it('menolak self-link', async () => {
    const { service, ids } = await setup();
    const res = await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'family_child', action: 'upsert', family_id: ids.f1, person_id: ids.a })],
    });
    expect(res.rejected).toEqual([expect.objectContaining({ code: 'SELF_LINK' })]);
  });

  it('op_id yang sama dikirim ulang tidak menaikkan rev lagi (idempoten)', async () => {
    const ctx = await setup();
    const { service, ids, db } = ctx;
    const edit = op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Sekali saja' } });

    const first = await service.push(OWNER, ids.tree, { ops: [edit] });
    const second = await service.push(OWNER, ids.tree, { ops: [edit] });

    expect(first.rev).toBe(2);
    expect(second.rev).toBe(2);
    expect(second.applied).toEqual([edit.op_id]);
    const [tree] = await db.select().from(schema.bjTrees).where(eq(schema.bjTrees.id, ids.tree));
    expect(tree!.rev).toBe(2);
  });

  it('event baru tanpa type ditolak FIELD_REQUIRED; dengan type diterima', async () => {
    const { service, ids } = await setup();
    const eventId = generateId();
    const noType = op({ entity: 'event', action: 'upsert', id: eventId, fields: { person_id: ids.a } });
    const withType = op({
      entity: 'event',
      action: 'upsert',
      id: eventId,
      fields: { type: 'birt', person_id: ids.a, date_text: '1960' },
    });

    const res1 = await service.push(OWNER, ids.tree, { ops: [noType] });
    expect(res1.rejected).toEqual([{ op_id: noType.op_id, code: 'FIELD_REQUIRED' }]);

    const res2 = await service.push(OWNER, ids.tree, { ops: [withType] });
    expect(res2.applied).toEqual([withType.op_id]);
  });

  it('nilai kolom yang tidak valid ditolak INVALID_FIELD', async () => {
    const { service, ids } = await setup();
    const res = await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { sex: 'X' } })],
    });
    expect(res.rejected).toEqual([expect.objectContaining({ code: 'INVALID_FIELD' })]);
  });

  it('bukan anggota: 404 TREE_NOT_FOUND', async () => {
    const { service, ids } = await setup();
    await expect(
      service.push('user-lain', ids.tree, {
        ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Bukan aku' } })],
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('peran viewer ditolak FORBIDDEN_ROLE', async () => {
    const { db, service, ids } = await setup();
    await db.insert(schema.bjTreeMembers).values({
      treeId: ids.tree,
      userId: 'user-viewer',
      role: 'viewer',
      joinedAt: NOW,
    });
    await expect(
      service.push('user-viewer', ids.tree, {
        ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Tidak boleh' } })],
      }),
    ).rejects.toMatchObject({ errorCode: 'FORBIDDEN_ROLE' });
    await expect(
      service.push('user-viewer', ids.tree, { ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'x' } })] }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('kalah balapan dengan push lain: muat ulang rev dan tetap berhasil', async () => {
    const ctx = await setup();
    const { repo, service, ids, db } = ctx;
    const real = repo.bumpTreeRev.bind(repo);
    let rival = true;
    repo.bumpTreeRev = async (treeId, fromRev, toRev, now) => {
      if (rival) {
        // Push lain menaikkan rev tepat sebelum kita.
        rival = false;
        await db.update(schema.bjTrees).set({ rev: fromRev + 1 }).where(eq(schema.bjTrees.id, treeId));
      }
      return real(treeId, fromRev, toRev, now);
    };

    const res = await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Menang setelah retry' } })],
    });

    expect(res.rev).toBe(3);
    expect((await personRow(ctx, ids.a)).name).toBe('Menang setelah retry');
  });

  it('hasil push bisa dibaca lagi lewat pull', async () => {
    const { service, ids } = await setup();
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'upsert', id: ids.a, fields: { name: 'Terbaca' } })],
    });
    const pulled = await service.pull(OWNER, ids.tree, 1);
    expect(pulled.persons).toEqual([expect.objectContaining({ id: ids.a, name: 'Terbaca', rev: 2 })]);
  });

  it('upsert panggilan terbaca di tabel bj_person_appellations lalu di pull', async () => {
    const ctx = await setup();
    const { db, service, ids } = ctx;
    const appId = generateId();

    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({
          entity: 'appellation',
          action: 'upsert',
          id: appId,
          fields: { person_id: ids.a, value: 'Paklong', sort_order: 0 },
        }),
      ],
    });
    expect(res.rejected).toEqual([]);
    const [row] = await db
      .select()
      .from(schema.bjPersonAppellations)
      .where(eq(schema.bjPersonAppellations.id, appId));
    expect(row).toMatchObject({ value: 'Paklong', personId: ids.a, rev: 2 });

    const pulled = await service.pull(OWNER, ids.tree, 1);
    expect(pulled.person_appellations).toEqual([
      expect.objectContaining({ id: appId, value: 'Paklong', person_id: ids.a, rev: 2 }),
    ]);
  });

  it('panggilan menunjuk orang yang sudah dihapus = ENTITY_DELETED', async () => {
    const { service, ids } = await setup();
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'person', action: 'delete', id: ids.y })],
    });
    const appId = generateId();
    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({
          entity: 'appellation',
          action: 'upsert',
          id: appId,
          fields: { person_id: ids.y, value: 'Pakcik', sort_order: 0 },
        }),
      ],
    });
    expect(res.rejected).toEqual([{ op_id: expect.any(String), code: 'ENTITY_DELETED' }]);
  });

  it('delete panggilan jadi tombstone dan muncul di pull', async () => {
    const ctx = await setup();
    const { db, service, ids } = ctx;
    const appId = generateId();
    await service.push(OWNER, ids.tree, {
      ops: [
        op({
          entity: 'appellation',
          action: 'upsert',
          id: appId,
          fields: { person_id: ids.a, value: 'Paklong', sort_order: 0 },
        }),
      ],
    });
    await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'appellation', action: 'delete', id: appId })],
    });
    const [row] = await db
      .select()
      .from(schema.bjPersonAppellations)
      .where(eq(schema.bjPersonAppellations.id, appId));
    expect(row!.deletedAt).toBe(NOW);
    const pulled = await service.pull(OWNER, ids.tree, 2);
    expect(pulled.person_appellations).toEqual([
      expect.objectContaining({ id: appId, deleted_at: NOW }),
    ]);
  });

  it('nama terstruktur + tanggal GEDCOM tersimpan dan terbaca di pull', async () => {
    const { service, ids, db } = await setup();
    const eventId = generateId();

    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({
          entity: 'person',
          action: 'upsert',
          id: ids.a,
          fields: {
            name: 'Pak Haji Udin bin Hasan',
            given: 'Udin',
            surname: 'bin Hasan',
            prefix: 'Pak Haji',
            nickname: 'Din',
          },
        }),
        op({
          entity: 'event',
          action: 'upsert',
          id: eventId,
          fields: {
            person_id: ids.a,
            type: 'birt',
            date_kind: 'about',
            date_from: '1950',
            date_text: null,
            place: 'Pontianak',
          },
        }),
      ],
    });
    expect(res.rejected).toEqual([]);

    const [person] = await db
      .select()
      .from(schema.bjPersons)
      .where(eq(schema.bjPersons.id, ids.a));
    expect(person!.given).toBe('Udin');
    expect(person!.surname).toBe('bin Hasan');
    expect(person!.prefix).toBe('Pak Haji');
    expect(person!.nickname).toBe('Din');

    const [event] = await db
      .select()
      .from(schema.bjEvents)
      .where(eq(schema.bjEvents.id, eventId));
    expect(event!.dateKind).toBe('about');
    expect(event!.dateFrom).toBe('1950');

    const pulled = await service.pull(OWNER, ids.tree, 1);
    expect(pulled.persons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: ids.a,
          given: 'Udin',
          surname: 'bin Hasan',
          prefix: 'Pak Haji',
          nickname: 'Din',
        }),
      ]),
    );
    expect(pulled.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: eventId,
          date_kind: 'about',
          date_from: '1950',
        }),
      ]),
    );
  });

  it('date_kind / date_from invalid ditolak INVALID_FIELD', async () => {
    const { service, ids } = await setup();
    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({
          entity: 'event',
          action: 'upsert',
          id: generateId(),
          fields: {
            person_id: ids.a,
            type: 'birt',
            date_kind: 'kira-kira',
            date_from: 'ABT 1950',
          },
        }),
      ],
    });
    expect(res.rejected.map((r) => r.code)).toEqual(['INVALID_FIELD']);
  });
});

describe('BejelujorSyncService.push: Phase 6B–6D', () => {
  it('marriage_kind, person_title, clan + person_clan tersimpan dan terbaca di pull', async () => {
    const { service, ids, db } = await setup();
    const titleId = generateId();
    const clanId = generateId();
    const personClanId = generateId();

    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({
          entity: 'family',
          action: 'upsert',
          id: ids.f1,
          fields: {
            partner1_id: ids.a,
            partner2_id: ids.x,
            marriage_kind: 'adat',
          },
        }),
        op({
          entity: 'person_title',
          action: 'upsert',
          id: titleId,
          fields: {
            person_id: ids.a,
            title: 'Datuk',
            granted_by: 'Kerajaan',
            sort_order: 0,
            date_kind: 'exact',
            date_from: '1990-01-01',
          },
        }),
        op({
          entity: 'clan',
          action: 'upsert',
          id: clanId,
          fields: { name: 'Suku Uji' },
        }),
        op({
          entity: 'person_clan',
          action: 'upsert',
          id: personClanId,
          fields: {
            person_id: ids.a,
            clan_id: clanId,
            acquired_kind: 'birth',
            sort_order: 0,
          },
        }),
      ],
    });
    expect(res.rejected).toEqual([]);

    const [fam] = await db.select().from(schema.bjFamilies).where(eq(schema.bjFamilies.id, ids.f1));
    expect(fam!.marriageKind).toBe('adat');
    const [title] = await db
      .select()
      .from(schema.bjPersonTitles)
      .where(eq(schema.bjPersonTitles.id, titleId));
    expect(title).toMatchObject({ title: 'Datuk', grantedBy: 'Kerajaan', personId: ids.a });
    const [clan] = await db.select().from(schema.bjClans).where(eq(schema.bjClans.id, clanId));
    expect(clan!.name).toBe('Suku Uji');
    const [pc] = await db
      .select()
      .from(schema.bjPersonClans)
      .where(eq(schema.bjPersonClans.id, personClanId));
    expect(pc).toMatchObject({
      personId: ids.a,
      clanId,
      acquiredKind: 'birth',
    });

    const pulled = await service.pull(OWNER, ids.tree, 1);
    expect(pulled.families).toEqual([
      expect.objectContaining({ id: ids.f1, marriage_kind: 'adat' }),
    ]);
    expect(pulled.person_titles).toEqual([
      expect.objectContaining({ id: titleId, title: 'Datuk', person_id: ids.a }),
    ]);
    expect(pulled.clans).toEqual([expect.objectContaining({ id: clanId, name: 'Suku Uji' })]);
    expect(pulled.person_clans).toEqual([
      expect.objectContaining({
        id: personClanId,
        person_id: ids.a,
        clan_id: clanId,
        acquired_kind: 'birth',
      }),
    ]);
  });

  it('person_clan ke clan yang tidak ada = REFERENCE_NOT_FOUND', async () => {
    const { service, ids } = await setup();
    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({
          entity: 'person_clan',
          action: 'upsert',
          id: generateId(),
          fields: {
            person_id: ids.a,
            clan_id: generateId(),
            acquired_kind: 'marriage',
            sort_order: 0,
          },
        }),
      ],
    });
    expect(res.rejected).toEqual([
      { op_id: expect.any(String), code: 'REFERENCE_NOT_FOUND' },
    ]);
  });
});

describe('opsBodySchema', () => {
  it('menolak lebih dari 200 op per push', () => {
    const ops = Array.from({ length: 201 }, () =>
      op({ entity: 'person', action: 'upsert', id: generateId(), fields: { name: 'x' } }),
    );
    expect(opsBodySchema.safeParse({ ops }).success).toBe(false);
  });

  it('menolak kolom yang tidak ada di whitelist (mis. layout)', () => {
    const body = { ops: [op({ entity: 'person', action: 'upsert', id: generateId(), fields: { layout_dx: 12 } as never })] };
    expect(opsBodySchema.safeParse(body).success).toBe(false);
  });

  it('menolak family_child tanpa family_id atau person_id', () => {
    const body = { ops: [op({ entity: 'family_child', action: 'upsert', family_id: generateId() })] };
    expect(opsBodySchema.safeParse(body).success).toBe(false);
  });
});

describe('BejelujorSyncService.push: judul silsilah (op tree)', () => {
  it('mengganti judul (dipangkas), menaikkan rev, dan pull membawa judul baru', async () => {
    const ctx = await setup();
    const { service, ids, db } = ctx;

    const res = await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'tree', action: 'upsert', id: ids.tree, fields: { title: '  Keluarga Baru  ' } })],
    });

    expect(res).toMatchObject({ rev: 2, rejected: [] });
    const [tree] = await db.select().from(schema.bjTrees).where(eq(schema.bjTrees.id, ids.tree));
    expect(tree!.title).toBe('Keluarga Baru');
    const page = await service.pull(OWNER, ids.tree, 0);
    expect(page.title).toBe('Keluarga Baru');
  });

  it('judul yang sama dengan sekarang tidak menaikkan rev', async () => {
    const { service, ids } = await setup();

    const res = await service.push(OWNER, ids.tree, {
      ops: [op({ entity: 'tree', action: 'upsert', id: ids.tree, fields: { title: 'Uji Push' } })],
    });

    expect(res.rev).toBe(1);
  });

  it('op ke silsilah lain, tanpa field title, atau judul kosong ditolak', async () => {
    const { service, ids } = await setup();

    const res = await service.push(OWNER, ids.tree, {
      ops: [
        op({ entity: 'tree', action: 'upsert', id: generateId(), fields: { title: 'Nyasar' } }),
        op({ entity: 'tree', action: 'upsert', id: ids.tree, fields: {} }),
        op({ entity: 'tree', action: 'upsert', id: ids.tree, fields: { title: '   ' } }),
      ],
    });

    expect(res.rev).toBe(1);
    expect(res.rejected.map((r) => r.code)).toEqual([
      'ENTITY_NOT_FOUND',
      'FIELD_REQUIRED',
      'INVALID_FIELD',
    ]);
  });

  it('op tree tidak bisa dihapus lewat sync', () => {
    const body = { ops: [op({ entity: 'tree', action: 'delete', id: generateId() })] };
    expect(opsBodySchema.safeParse(body).success).toBe(false);
  });
});
