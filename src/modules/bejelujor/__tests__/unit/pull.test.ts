import { describe, expect, it } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/shared/database/drizzle/schema';
import { NotFoundError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { BejelujorSyncService } from '../../application/bejelujor-sync.service';
import { cutAtRevBoundary } from '../../domain/pull-page';
import { snapshotSchema } from '../../domain/ops';

const NOW = '2026-12-03T00:00:00.000Z';

async function setup(pullPageRows?: number) {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
  const service = new BejelujorSyncService({
    repo: new BejelujorSyncRepository(db),
    now: () => NOW,
    pullPageRows,
  });
  return { db, service };
}

function snapshot(personCount: number) {
  const treeId = generateId();
  return snapshotSchema.parse({
    tree: { id: treeId, title: 'Uji Pull' },
    persons: Array.from({ length: personCount }, (_, i) => ({
      id: generateId(),
      name: `Orang ${i}`,
      sex: 'U',
      is_living: null,
      notes: null,
      updated_at: NOW,
    })),
    families: [],
    family_children: [],
    events: [],
  });
}

/** Naikkan rev tree dan tulis baris baru dengan rev itu (simulasi push). */
async function addPersonsAtRev(
  db: Awaited<ReturnType<typeof setup>>['db'],
  treeId: string,
  rev: number,
  count: number,
) {
  await db
    .update(schema.bjTrees)
    .set({ rev })
    .where(eq(schema.bjTrees.id, treeId));
  for (let i = 0; i < count; i++) {
    await db.insert(schema.bjPersons).values({
      id: generateId(),
      treeId,
      sex: 'U',
      updatedAt: NOW,
      rev,
      updatedBy: 'user-owner',
    });
  }
}

describe('BejelujorSyncService.pull', () => {
  it('bukan anggota dan silsilah yang dihapus sama-sama 404', async () => {
    const { db, service } = await setup();
    const body = snapshot(1);
    await service.createFromSnapshot('user-owner', body);

    await expect(service.pull('user-lain', body.tree.id, 0)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.pull('user-lain', body.tree.id, 0)).rejects.toMatchObject({
      errorCode: 'TREE_NOT_FOUND',
    });

    await db
      .update(schema.bjTrees)
      .set({ deletedAt: NOW })
      .where(eq(schema.bjTrees.id, body.tree.id));
    await expect(service.pull('user-owner', body.tree.id, 0)).rejects.toMatchObject({
      errorCode: 'TREE_NOT_FOUND',
    });
  });

  it('since 0 mengirim semua baris, my_role owner, has_more false', async () => {
    const { service } = await setup();
    const body = snapshot(3);
    await service.createFromSnapshot('user-owner', body);

    const res = await service.pull('user-owner', body.tree.id, 0);

    expect(res).toMatchObject({ rev: 1, my_role: 'owner', has_more: false, next_since: null });
    expect(res.persons).toHaveLength(3);
    expect(res.persons[0]).toMatchObject({ rev: 1, updated_by: 'user-owner', deleted_at: null });
    expect(res.person_appellations).toEqual([]);
    expect(res.person_titles).toEqual([]);
    expect(res.clans).toEqual([]);
    expect(res.person_clans).toEqual([]);
  });

  it('snapshot dengan person_appellations ikut terbawa di pull since 0', async () => {
    const { service } = await setup();
    const body = snapshot(1);
    const personId = body.persons[0]!.id;
    const appellationId = generateId();
    const fullBody = {
      ...body,
      person_appellations: [
        {
          id: appellationId,
          person_id: personId,
          value: 'Paklong',
          sort_order: 0,
          updated_at: NOW,
        },
      ],
    };
    await service.createFromSnapshot('user-owner', fullBody);

    const res = await service.pull('user-owner', body.tree.id, 0);
    expect(res.person_appellations).toHaveLength(1);
    expect(res.person_appellations[0]).toMatchObject({
      id: appellationId,
      person_id: personId,
      value: 'Paklong',
      sort_order: 0,
      rev: 1,
      updated_by: 'user-owner',
      deleted_at: null,
    });
  });

  it('since = rev terbaru tidak mengirim apa pun', async () => {
    const { service } = await setup();
    const body = snapshot(2);
    await service.createFromSnapshot('user-owner', body);

    const res = await service.pull('user-owner', body.tree.id, 1);
    expect(res.persons).toEqual([]);
    expect(res.has_more).toBe(false);
  });

  it('hanya mengirim baris dengan rev > since, termasuk tombstone', async () => {
    const { db, service } = await setup();
    const body = snapshot(2);
    await service.createFromSnapshot('user-owner', body);
    const [keep, gone] = body.persons;

    // rev 2: satu orang diubah, satu dihapus (tombstone).
    await db.update(schema.bjTrees).set({ rev: 2 }).where(eq(schema.bjTrees.id, body.tree.id));
    await db
      .update(schema.bjPersons)
      .set({ name: 'Nama Baru', rev: 2 })
      .where(eq(schema.bjPersons.id, keep!.id));
    await db
      .update(schema.bjPersons)
      .set({ deletedAt: NOW, rev: 2 })
      .where(eq(schema.bjPersons.id, gone!.id));

    const res = await service.pull('user-owner', body.tree.id, 1);

    expect(res.rev).toBe(2);
    expect(res.persons.map((p) => p.id).sort()).toEqual([keep!.id, gone!.id].sort());
    const deleted = res.persons.find((p) => p.id === gone!.id);
    expect(deleted?.deleted_at).toBe(NOW);
  });

  it('memotong halaman di batas rev dan melanjutkan dari next_since tanpa kehilangan baris', async () => {
    // pageRows 3: snapshot 2 orang di rev 1, lalu 3 orang di rev 2 (total 5).
    const { db, service } = await setup(3);
    const body = snapshot(2);
    await service.createFromSnapshot('user-owner', body);
    await addPersonsAtRev(db, body.tree.id, 2, 3);

    const first = await service.pull('user-owner', body.tree.id, 0);
    expect(first.has_more).toBe(true);
    expect(first.next_since).toBe(1);
    expect(first.persons).toHaveLength(2);
    expect(first.persons.every((p) => p.rev === 1)).toBe(true);

    const second = await service.pull('user-owner', body.tree.id, first.next_since!);
    expect(second.has_more).toBe(false);
    expect(second.persons).toHaveLength(3);

    const seen = new Set([...first.persons, ...second.persons].map((p) => p.id));
    expect(seen.size).toBe(5);
  });
});

describe('cutAtRevBoundary', () => {
  it('tidak memotong kalau semua tabel muat', () => {
    const tables = { persons: [{ rev: 1 }, { rev: 2 }], events: [] as { rev: number }[] };
    const res = cutAtRevBoundary(tables, 3, 0);
    expect(res.nextSince).toBeNull();
    expect(res.tables).toBe(tables);
  });

  it('membuang rev yang terpotong, nextSince = cut - 1', () => {
    const res = cutAtRevBoundary({ persons: [{ rev: 1 }, { rev: 1 }, { rev: 2 }, { rev: 2 }] }, 3, 0);
    expect(res.nextSince).toBe(1);
    expect(res.tables.persons).toEqual([{ rev: 1 }, { rev: 1 }]);
  });

  it('mengambil rev terkecil dari beberapa tabel yang terpotong', () => {
    const res = cutAtRevBoundary(
      {
        persons: [{ rev: 1 }, { rev: 2 }, { rev: 3 }, { rev: 3 }],
        events: [{ rev: 1 }, { rev: 1 }, { rev: 2 }, { rev: 2 }],
      },
      3,
      0,
    );
    // persons cut di 3, events cut di 2 -> ambil 2
    expect(res.nextSince).toBe(1);
    expect(res.tables.persons).toEqual([{ rev: 1 }]);
    expect(res.tables.events).toEqual([{ rev: 1 }, { rev: 1 }]);
  });

  it('melempar error kalau satu rev tidak muat dalam halaman (tidak akan terjadi dengan batas snapshot)', () => {
    expect(() =>
      cutAtRevBoundary({ persons: [{ rev: 1 }, { rev: 1 }, { rev: 1 }, { rev: 1 }] }, 3, 0),
    ).toThrow(/pull macet/);
  });
});
