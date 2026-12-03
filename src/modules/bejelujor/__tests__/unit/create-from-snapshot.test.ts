import { describe, expect, it } from 'vitest';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/shared/database/drizzle/schema';
import { BadRequestError, ConflictError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';
import { BejelujorSyncService } from '../../application/bejelujor-sync.service';
import { BJ_ULID_RE, opsBodySchema, snapshotSchema, type SnapshotBody } from '../../domain/ops';

const NOW = '2026-12-03T00:00:00.000Z';

async function setup() {
  const client = createClient({ url: ':memory:' });
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'src/shared/database/drizzle/migrations' });
  const service = new BejelujorSyncService({
    repo: new BejelujorSyncRepository(db),
    now: () => NOW,
  });
  return { db, service };
}

/** Keluarga kecil: P + X punya anak K. K menikah dengan M (F2). */
function smallSnapshot(): SnapshotBody {
  const [treeId, p, x, k, m, fam1, fam2] = Array.from({ length: 7 }, () => generateId());
  return snapshotSchema.parse({
    tree: { id: treeId, title: 'Keluarga Uji' },
    persons: [
      { id: p, name: 'Pak P', sex: 'M', is_living: 0, notes: null, updated_at: NOW },
      { id: x, name: 'Bu X', sex: 'F', is_living: 0, notes: null, updated_at: NOW },
      { id: k, name: 'Anak K', sex: 'M', is_living: 1, notes: 'catatan', updated_at: NOW },
      { id: m, name: 'Menantu M', sex: 'F', is_living: 1, notes: null, updated_at: NOW },
    ],
    families: [
      { id: fam1, partner1_id: p, partner2_id: x, relation_status: 'married', updated_at: NOW },
      { id: fam2, partner1_id: k, partner2_id: m, relation_status: 'married', updated_at: NOW },
    ],
    family_children: [{ family_id: fam1, person_id: k, pedigree: 'birth', sort_order: 0 }],
    events: [
      { id: generateId(), person_id: k, family_id: null, type: 'birt', date_text: '1990', place: 'Bandung', updated_at: NOW },
    ],
  });
}

describe('BejelujorSyncService.createFromSnapshot', () => {
  it('menulis tree, anggota owner, dan semua baris dengan rev 1', async () => {
    const { db, service } = await setup();
    const body = smallSnapshot();

    const result = await service.createFromSnapshot('user-owner', body);

    expect(result).toEqual({ id: body.tree.id, rev: 1 });
    const [tree] = await db.select().from(schema.bjTrees).where(eq(schema.bjTrees.id, body.tree.id));
    expect(tree).toMatchObject({ ownerUserId: 'user-owner', rev: 1, title: 'Keluarga Uji' });

    const [member] = await db.select().from(schema.bjTreeMembers).where(eq(schema.bjTreeMembers.treeId, body.tree.id));
    expect(member).toMatchObject({ userId: 'user-owner', role: 'owner' });

    const persons = await db.select().from(schema.bjPersons).where(eq(schema.bjPersons.treeId, body.tree.id));
    expect(persons).toHaveLength(4);
    expect(persons.every((p) => p.rev === 1 && p.updatedBy === 'user-owner')).toBe(true);

    const links = await db.select().from(schema.bjFamilyChildren).where(eq(schema.bjFamilyChildren.treeId, body.tree.id));
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ pedigree: 'birth', rev: 1 });
  });

  it('id silsilah yang sudah ada dibalas TREE_EXISTS dan tidak menulis ulang', async () => {
    const { db, service } = await setup();
    const body = smallSnapshot();
    await service.createFromSnapshot('user-owner', body);

    const attempt = service.createFromSnapshot('user-owner', body);
    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    await expect(attempt).rejects.toMatchObject({ errorCode: 'TREE_EXISTS' });

    const persons = await db.select().from(schema.bjPersons);
    expect(persons).toHaveLength(4);
  });

  it('TREE_EXISTS juga untuk pemilik lain, tanpa membocorkan isi', async () => {
    const { service } = await setup();
    const body = smallSnapshot();
    await service.createFromSnapshot('user-owner', body);

    await expect(service.createFromSnapshot('user-lain', body)).rejects.toMatchObject({
      errorCode: 'TREE_EXISTS',
    });
  });

  it('menolak siklus keturunan dan tidak menulis apa pun', async () => {
    const { db, service } = await setup();
    const [treeId, a, b, f1, f2] = Array.from({ length: 5 }, () => generateId());
    // B anak dari F1 (orang tua A). A dijadikan anak dari F2 (orang tua B) -> siklus.
    const body = snapshotSchema.parse({
      tree: { id: treeId, title: 'Siklus' },
      persons: [
        { id: a, name: 'A', sex: 'M', is_living: null, notes: null, updated_at: NOW },
        { id: b, name: 'B', sex: 'F', is_living: null, notes: null, updated_at: NOW },
      ],
      families: [
        { id: f1, partner1_id: a, partner2_id: null, relation_status: null, updated_at: NOW },
        { id: f2, partner1_id: b, partner2_id: null, relation_status: null, updated_at: NOW },
      ],
      family_children: [
        { family_id: f1, person_id: b, pedigree: 'birth', sort_order: 0 },
        { family_id: f2, person_id: a, pedigree: 'birth', sort_order: 0 },
      ],
      events: [],
    });

    const attempt = service.createFromSnapshot('user-owner', body);
    await expect(attempt).rejects.toBeInstanceOf(BadRequestError);
    await expect(attempt).rejects.toMatchObject({ errorCode: 'PARENT_CYCLE' });
    expect(await db.select().from(schema.bjTrees)).toHaveLength(0);
  });

  it('menolak pasangan yang merujuk orang yang tidak ada di snapshot', async () => {
    const { service } = await setup();
    const body = smallSnapshot();
    body.families[0]!.partner1_id = generateId();

    await expect(service.createFromSnapshot('user-owner', body)).rejects.toMatchObject({
      errorCode: 'REFERENCE_NOT_FOUND',
    });
  });

  it('menolak id orang ganda', async () => {
    const { service } = await setup();
    const body = smallSnapshot();
    body.persons.push({ ...body.persons[0]! });

    await expect(service.createFromSnapshot('user-owner', body)).rejects.toMatchObject({
      errorCode: 'DUPLICATE_ID',
    });
  });

  it('menulis lebih dari satu chunk (250 orang) dalam satu snapshot', async () => {
    const { db, service } = await setup();
    const body = smallSnapshot();
    body.persons = Array.from({ length: 250 }, (_, i) => ({
      id: generateId(),
      name: `Orang ${i}`,
      sex: 'U' as const,
      is_living: null,
      notes: null,
      updated_at: NOW,
    }));
    body.families = [];
    body.family_children = [];
    body.events = [];

    await service.createFromSnapshot('user-owner', body);

    const persons = await db.select().from(schema.bjPersons).where(eq(schema.bjPersons.treeId, body.tree.id));
    expect(persons).toHaveLength(250);
  });

  it('skema menolak lebih dari 2.000 orang', () => {
    const base = smallSnapshot();
    const tooMany = {
      ...base,
      persons: Array.from({ length: 2001 }, () => ({
        id: generateId(),
        name: null,
        sex: 'U',
        is_living: null,
        notes: null,
        updated_at: NOW,
      })),
    };
    expect(snapshotSchema.safeParse(tooMany).success).toBe(false);
  });

  it('menerima ULID huruf kecil dari klien Dart dan menyimpan huruf aslinya', () => {
    const raw = {
      tree: { id: '01m8xf61xt8evgejyhsfjzqhr5', title: 'keluarga' },
      persons: [
        {
          id: '01m8xf61yq03ntd9a9seeb0hgd',
          name: 'babayaga',
          sex: 'M',
          is_living: null,
          notes: null,
          updated_at: '2026-12-03T08:08:55.483945Z',
        },
      ],
      families: [],
      family_children: [],
      events: [],
    };
    const parsed = snapshotSchema.safeParse(raw);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.tree.id).toBe('01m8xf61xt8evgejyhsfjzqhr5');
    expect(parsed.data.persons[0]?.id).toBe('01m8xf61yq03ntd9a9seeb0hgd');

    const op = opsBodySchema.safeParse({
      ops: [
        {
          op_id: '01m8xf61xt8evgejyhsfjzqhr5',
          entity: 'person',
          action: 'upsert',
          id: '01m8xf61yq03ntd9a9seeb0hgd',
          base_rev: 1,
          fields: { name: 'babayaga' },
        },
      ],
    });
    expect(op.success).toBe(true);
  });

  it('tetap menolak I, L, O, U di ULID', () => {
    expect(BJ_ULID_RE.test('01M8XF61XT8EVGEJYHSFJZQHI5')).toBe(false);
    expect(BJ_ULID_RE.test('01llllllllllllllllllllllll')).toBe(false);
    expect(BJ_ULID_RE.test('01oooooooooooooooooooooooo')).toBe(false);
    expect(BJ_ULID_RE.test('01uuuuuuuuuuuuuuuuuuuuuuuu')).toBe(false);
    expect(BJ_ULID_RE.test('01M8XF61XT8EVGEJYHSFJZQHR5')).toBe(true);
  });
});
