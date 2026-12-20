import { and, asc, desc, eq, gt, gte, inArray, isNull, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  bjAppliedOps,
  bjAssetPurgeQueue,
  bjClans,
  bjEvents,
  bjFamilies,
  bjFamilyChildren,
  bjHistory,
  bjPersonAppellations,
  bjPersonClans,
  bjPersonTitles,
  bjPersons,
  bjPlaces,
  bjPublicShares,
  bjTreeInvites,
  bjTreeMembers,
  bjTrees,
} from '@/shared/database/drizzle/schema/bejelujor.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import { ForbiddenError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import type {
  AppellationRow,
  ClanRow,
  EventRow,
  FamilyRow,
  HistoryEntry,
  LinkRow,
  PersonClanRow,
  PersonRow,
  PersonTitleRow,
  SyncModel,
} from '../domain/push-apply';

/** Baris per INSERT. Satu batch berisi banyak statement, tetap satu request HTTP. */
const INSERT_CHUNK = 100;

function chunked<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/** `inArray` dengan daftar kosong → tidak cocok apa pun (drizzle tidak menerima array kosong). */
function idsIn(col: SQLiteColumn, ids: string[]) {
  return ids.length === 0 ? sql`1 = 0` : inArray(col, ids);
}

export interface SnapshotWrite {
  tree: typeof bjTrees.$inferInsert;
  member: typeof bjTreeMembers.$inferInsert;
  persons: Array<typeof bjPersons.$inferInsert>;
  families: Array<typeof bjFamilies.$inferInsert>;
  familyChildren: Array<typeof bjFamilyChildren.$inferInsert>;
  events: Array<typeof bjEvents.$inferInsert>;
  appellations: Array<typeof bjPersonAppellations.$inferInsert>;
  personTitles: Array<typeof bjPersonTitles.$inferInsert>;
  clans: Array<typeof bjClans.$inferInsert>;
  personClans: Array<typeof bjPersonClans.$inferInsert>;
}

export interface TreeMembership {
  treeId: string;
  title: string;
  rev: number;
  role: 'owner' | 'editor' | 'viewer';
}

export interface PushState {
  membership: TreeMembership | null;
  model: SyncModel;
  appliedOpIds: Set<string>;
}

export interface PushWrite {
  treeId: string;
  rev: number;
  userId: string;
  now: string;
  model: SyncModel;
  changed: {
    tree: boolean;
    persons: string[];
    families: string[];
    links: string[];
    events: string[];
    appellations: string[];
    person_titles: string[];
    clans: string[];
    person_clans: string[];
  };
  appliedOpIds: string[];
  history: HistoryEntry[];
}

// ---- mapping: baris drizzle (camelCase) <-> model push (snake_case) ----

function personFromDb(r: typeof bjPersons.$inferSelect): PersonRow {
  return {
    id: r.id,
    name: r.name,
    given: r.given ?? null,
    surname: r.surname ?? null,
    prefix: r.prefix ?? null,
    suffix: r.suffix ?? null,
    nickname: r.nickname ?? null,
    sex: r.sex,
    is_living: r.isLiving as 0 | 1 | null,
    notes: r.notes,
    linked_user_id: r.linkedUserId ?? null,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function familyFromDb(r: typeof bjFamilies.$inferSelect): FamilyRow {
  return {
    id: r.id,
    partner1_id: r.partner1Id,
    partner2_id: r.partner2Id,
    relation_status: r.relationStatus,
    marriage_kind: r.marriageKind ?? null,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function linkFromDb(r: typeof bjFamilyChildren.$inferSelect): LinkRow {
  return {
    family_id: r.familyId,
    person_id: r.personId,
    pedigree: r.pedigree,
    sort_order: r.sortOrder,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function eventFromDb(r: typeof bjEvents.$inferSelect): EventRow {
  return {
    id: r.id,
    person_id: r.personId,
    family_id: r.familyId,
    type: r.type,
    title: r.title ?? null,
    date_text: r.dateText,
    date_kind: r.dateKind ?? null,
    date_from: r.dateFrom ?? null,
    date_to: r.dateTo ?? null,
    place: r.place,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function appellationFromDb(r: typeof bjPersonAppellations.$inferSelect): AppellationRow {
  return {
    id: r.id,
    person_id: r.personId,
    value: r.value,
    sort_order: r.sortOrder,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function personTitleFromDb(r: typeof bjPersonTitles.$inferSelect): PersonTitleRow {
  return {
    id: r.id,
    person_id: r.personId,
    title: r.title,
    granted_by: r.grantedBy ?? null,
    note: r.note ?? null,
    sort_order: r.sortOrder,
    date_text: r.dateText ?? null,
    date_kind: r.dateKind ?? null,
    date_from: r.dateFrom ?? null,
    date_to: r.dateTo ?? null,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function clanFromDb(r: typeof bjClans.$inferSelect): ClanRow {
  return {
    id: r.id,
    name: r.name,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function personClanFromDb(r: typeof bjPersonClans.$inferSelect): PersonClanRow {
  return {
    id: r.id,
    person_id: r.personId,
    clan_id: r.clanId,
    acquired_kind: r.acquiredKind,
    sort_order: r.sortOrder,
    updated_at: r.updatedAt,
    rev: r.rev,
    updated_by: r.updatedBy,
    deleted_at: r.deletedAt,
  };
}

function personToDb(treeId: string, p: PersonRow): typeof bjPersons.$inferInsert {
  return {
    id: p.id,
    treeId,
    name: p.name,
    given: p.given,
    surname: p.surname,
    prefix: p.prefix,
    suffix: p.suffix,
    nickname: p.nickname,
    sex: p.sex,
    isLiving: p.is_living,
    notes: p.notes,
    linkedUserId: p.linked_user_id,
    updatedAt: p.updated_at,
    rev: p.rev,
    updatedBy: p.updated_by,
    deletedAt: p.deleted_at,
  };
}

function familyToDb(treeId: string, f: FamilyRow): typeof bjFamilies.$inferInsert {
  return {
    id: f.id,
    treeId,
    partner1Id: f.partner1_id,
    partner2Id: f.partner2_id,
    relationStatus: f.relation_status,
    marriageKind: f.marriage_kind,
    updatedAt: f.updated_at,
    rev: f.rev,
    updatedBy: f.updated_by,
    deletedAt: f.deleted_at,
  };
}

function linkToDb(treeId: string, l: LinkRow): typeof bjFamilyChildren.$inferInsert {
  return {
    treeId,
    familyId: l.family_id,
    personId: l.person_id,
    pedigree: l.pedigree,
    sortOrder: l.sort_order,
    updatedAt: l.updated_at,
    rev: l.rev,
    updatedBy: l.updated_by,
    deletedAt: l.deleted_at,
  };
}

function eventToDb(treeId: string, e: EventRow): typeof bjEvents.$inferInsert {
  return {
    id: e.id,
    treeId,
    personId: e.person_id,
    familyId: e.family_id,
    type: e.type,
    title: e.title,
    dateText: e.date_text,
    dateKind: (e.date_kind as typeof bjEvents.$inferInsert.dateKind) ?? null,
    dateFrom: e.date_from,
    dateTo: e.date_to,
    place: e.place,
    updatedAt: e.updated_at,
    rev: e.rev,
    updatedBy: e.updated_by,
    deletedAt: e.deleted_at,
  };
}

function appellationToDb(treeId: string, a: AppellationRow): typeof bjPersonAppellations.$inferInsert {
  return {
    id: a.id,
    treeId,
    personId: a.person_id,
    value: a.value,
    sortOrder: a.sort_order,
    updatedAt: a.updated_at,
    rev: a.rev,
    updatedBy: a.updated_by,
    deletedAt: a.deleted_at,
  };
}

function personTitleToDb(treeId: string, t: PersonTitleRow): typeof bjPersonTitles.$inferInsert {
  return {
    id: t.id,
    treeId,
    personId: t.person_id,
    title: t.title,
    grantedBy: t.granted_by,
    note: t.note,
    sortOrder: t.sort_order,
    dateText: t.date_text,
    dateKind: (t.date_kind as typeof bjPersonTitles.$inferInsert.dateKind) ?? null,
    dateFrom: t.date_from,
    dateTo: t.date_to,
    updatedAt: t.updated_at,
    rev: t.rev,
    updatedBy: t.updated_by,
    deletedAt: t.deleted_at,
  };
}

function clanToDb(treeId: string, c: ClanRow): typeof bjClans.$inferInsert {
  return {
    id: c.id,
    treeId,
    name: c.name,
    updatedAt: c.updated_at,
    rev: c.rev,
    updatedBy: c.updated_by,
    deletedAt: c.deleted_at,
  };
}

function personClanToDb(treeId: string, pc: PersonClanRow): typeof bjPersonClans.$inferInsert {
  return {
    id: pc.id,
    treeId,
    personId: pc.person_id,
    clanId: pc.clan_id,
    acquiredKind: pc.acquired_kind,
    sortOrder: pc.sort_order,
    updatedAt: pc.updated_at,
    rev: pc.rev,
    updatedBy: pc.updated_by,
    deletedAt: pc.deleted_at,
  };
}

export class BejelujorSyncRepository {
  constructor(private readonly db: AppDatabase) {}

  private membershipQuery(treeId: string, userId: string) {
    return this.db
      .select({
        treeId: bjTrees.id,
        title: bjTrees.title,
        rev: bjTrees.rev,
        role: bjTreeMembers.role,
      })
      .from(bjTreeMembers)
      .innerJoin(bjTrees, eq(bjTrees.id, bjTreeMembers.treeId))
      .where(
        and(
          eq(bjTreeMembers.treeId, treeId),
          eq(bjTreeMembers.userId, userId),
          isNull(bjTreeMembers.revokedAt),
          isNull(bjTrees.deletedAt),
        ),
      )
      .limit(1);
  }

  async findTree(treeId: string) {
    const [row] = await this.db
      .select({
        id: bjTrees.id,
        ownerUserId: bjTrees.ownerUserId,
        rev: bjTrees.rev,
        deletedAt: bjTrees.deletedAt,
      })
      .from(bjTrees)
      .where(eq(bjTrees.id, treeId))
      .limit(1);
    return row ?? null;
  }

  /** Satu query: keanggotaan + rev tree. Null = bukan anggota atau tree dihapus. */
  async findMembership(treeId: string, userId: string): Promise<TreeMembership | null> {
    const [row] = await this.membershipQuery(treeId, userId);
    return row ?? null;
  }

  /**
   * Lima SELECT dalam satu `db.batch` (satu subrequest). Tiap tabel mengambil
   * `limit` baris (urut rev), termasuk tombstone.
   */
  async pullBatch(treeId: string, since: number, limit: number) {
    const [persons, families, familyChildren, events, appellations, personTitles, clans, personClans] =
      await this.db.batch([
        this.db
          .select()
          .from(bjPersons)
          .where(and(eq(bjPersons.treeId, treeId), gt(bjPersons.rev, since)))
          .orderBy(asc(bjPersons.rev), asc(bjPersons.id))
          .limit(limit),
        this.db
          .select()
          .from(bjFamilies)
          .where(and(eq(bjFamilies.treeId, treeId), gt(bjFamilies.rev, since)))
          .orderBy(asc(bjFamilies.rev), asc(bjFamilies.id))
          .limit(limit),
        this.db
          .select()
          .from(bjFamilyChildren)
          .where(and(eq(bjFamilyChildren.treeId, treeId), gt(bjFamilyChildren.rev, since)))
          .orderBy(
            asc(bjFamilyChildren.rev),
            asc(bjFamilyChildren.familyId),
            asc(bjFamilyChildren.personId),
          )
          .limit(limit),
        this.db
          .select()
          .from(bjEvents)
          .where(and(eq(bjEvents.treeId, treeId), gt(bjEvents.rev, since)))
          .orderBy(asc(bjEvents.rev), asc(bjEvents.id))
          .limit(limit),
        this.db
          .select()
          .from(bjPersonAppellations)
          .where(and(eq(bjPersonAppellations.treeId, treeId), gt(bjPersonAppellations.rev, since)))
          .orderBy(asc(bjPersonAppellations.rev), asc(bjPersonAppellations.id))
          .limit(limit),
        this.db
          .select()
          .from(bjPersonTitles)
          .where(and(eq(bjPersonTitles.treeId, treeId), gt(bjPersonTitles.rev, since)))
          .orderBy(asc(bjPersonTitles.rev), asc(bjPersonTitles.id))
          .limit(limit),
        this.db
          .select()
          .from(bjClans)
          .where(and(eq(bjClans.treeId, treeId), gt(bjClans.rev, since)))
          .orderBy(asc(bjClans.rev), asc(bjClans.id))
          .limit(limit),
        this.db
          .select()
          .from(bjPersonClans)
          .where(and(eq(bjPersonClans.treeId, treeId), gt(bjPersonClans.rev, since)))
          .orderBy(asc(bjPersonClans.rev), asc(bjPersonClans.id))
          .limit(limit),
      ]);
    return {
      persons: persons as Array<typeof bjPersons.$inferSelect>,
      families: families as Array<typeof bjFamilies.$inferSelect>,
      familyChildren: familyChildren as Array<typeof bjFamilyChildren.$inferSelect>,
      events: events as Array<typeof bjEvents.$inferSelect>,
      appellations: appellations as Array<typeof bjPersonAppellations.$inferSelect>,
      personTitles: personTitles as Array<typeof bjPersonTitles.$inferSelect>,
      clans: clans as Array<typeof bjClans.$inferSelect>,
      personClans: personClans as Array<typeof bjPersonClans.$inferSelect>,
    };
  }

  /**
   * Satu `db.batch` (1 subrequest) untuk push: keanggotaan, seluruh baris tree
   * (termasuk tombstone, dibutuhkan untuk cek graph), event/appellation/title/
   * clan/person_clan yang disentuh, dan op_id yang sudah pernah diterapkan.
   */
  async loadPushState(
    treeId: string,
    userId: string,
    opIds: string[],
    eventIds: string[],
    appellationIds: string[],
    personTitleIds: string[],
    _clanIds: string[],
    personClanIds: string[],
  ): Promise<PushState> {
    const [
      membership,
      persons,
      families,
      links,
      events,
      appellations,
      personTitles,
      clans,
      personClans,
      applied,
    ] = await this.db.batch([
      this.membershipQuery(treeId, userId),
      this.db.select().from(bjPersons).where(eq(bjPersons.treeId, treeId)),
      this.db.select().from(bjFamilies).where(eq(bjFamilies.treeId, treeId)),
      this.db.select().from(bjFamilyChildren).where(eq(bjFamilyChildren.treeId, treeId)),
      this.db
        .select()
        .from(bjEvents)
        .where(and(eq(bjEvents.treeId, treeId), idsIn(bjEvents.id, eventIds))),
      this.db
        .select()
        .from(bjPersonAppellations)
        .where(
          and(
            eq(bjPersonAppellations.treeId, treeId),
            idsIn(bjPersonAppellations.id, appellationIds),
          ),
        ),
      this.db
        .select()
        .from(bjPersonTitles)
        .where(
          and(eq(bjPersonTitles.treeId, treeId), idsIn(bjPersonTitles.id, personTitleIds)),
        ),
      // ponytail: full load clans (≤500) so person_clan update tanpa fields.clan_id
      // tetap lolos refCode. clanIds dari service tetap dikumpulkan untuk ops baru.
      this.db.select().from(bjClans).where(eq(bjClans.treeId, treeId)),
      this.db
        .select()
        .from(bjPersonClans)
        .where(
          and(eq(bjPersonClans.treeId, treeId), idsIn(bjPersonClans.id, personClanIds)),
        ),
      this.db
        .select({ opId: bjAppliedOps.opId })
        .from(bjAppliedOps)
        .where(idsIn(bjAppliedOps.opId, opIds)),
    ]);

    const membershipRow = (membership as TreeMembership[])[0] ?? null;
    const model: SyncModel = {
      treeId,
      title: membershipRow?.title ?? '',
      persons: new Map(),
      families: new Map(),
      links: new Map(),
      events: new Map(),
      appellations: new Map(),
      person_titles: new Map(),
      clans: new Map(),
      person_clans: new Map(),
    };
    for (const r of persons as Array<typeof bjPersons.$inferSelect>) {
      model.persons.set(r.id, personFromDb(r));
    }
    for (const r of families as Array<typeof bjFamilies.$inferSelect>) {
      model.families.set(r.id, familyFromDb(r));
    }
    for (const r of links as Array<typeof bjFamilyChildren.$inferSelect>) {
      model.links.set(`${r.familyId}|${r.personId}`, linkFromDb(r));
    }
    for (const r of events as Array<typeof bjEvents.$inferSelect>) {
      model.events.set(r.id, eventFromDb(r));
    }
    for (const r of appellations as Array<typeof bjPersonAppellations.$inferSelect>) {
      model.appellations.set(r.id, appellationFromDb(r));
    }
    for (const r of personTitles as Array<typeof bjPersonTitles.$inferSelect>) {
      model.person_titles.set(r.id, personTitleFromDb(r));
    }
    for (const r of clans as Array<typeof bjClans.$inferSelect>) {
      model.clans.set(r.id, clanFromDb(r));
    }
    for (const r of personClans as Array<typeof bjPersonClans.$inferSelect>) {
      model.person_clans.set(r.id, personClanFromDb(r));
    }

    return {
      membership: membershipRow,
      model,
      appliedOpIds: new Set((applied as Array<{ opId: string }>).map((r) => r.opId)),
    };
  }

  /**
   * Naikkan rev tree hanya kalau rev masih `fromRev`. False = ada push lain
   * yang lebih dulu; pemanggil harus memuat ulang dan mencoba lagi.
   */
  async bumpTreeRev(treeId: string, fromRev: number, toRev: number, now: string): Promise<boolean> {
    const rows = await this.db
      .update(bjTrees)
      .set({ rev: toRev, updatedAt: now })
      .where(and(eq(bjTrees.id, treeId), eq(bjTrees.rev, fromRev)))
      .returning({ id: bjTrees.id });
    return rows.length === 1;
  }

  /**
   * Hard-delete silsilah + anak FK. Antrean prefix Cloudinary untuk Action
   * purge (tidak memblokir hapus DB).
   */
  async hardDeleteTree(treeId: string, now: string): Promise<void> {
    const statements: BatchItem<'sqlite'>[] = [
      this.db.insert(bjAssetPurgeQueue).values({
        id: generateId(),
        treeId,
        publicIdPrefix: `bejelujor/${treeId}/`,
        createdAt: now,
      }),
      this.db.delete(bjHistory).where(eq(bjHistory.treeId, treeId)),
      this.db.delete(bjAppliedOps).where(eq(bjAppliedOps.treeId, treeId)),
      this.db.delete(bjTreeInvites).where(eq(bjTreeInvites.treeId, treeId)),
      this.db.delete(bjTreeMembers).where(eq(bjTreeMembers.treeId, treeId)),
      this.db.delete(bjPersonAppellations).where(eq(bjPersonAppellations.treeId, treeId)),
      this.db.delete(bjPersonTitles).where(eq(bjPersonTitles.treeId, treeId)),
      this.db.delete(bjPersonClans).where(eq(bjPersonClans.treeId, treeId)),
      this.db.delete(bjClans).where(eq(bjClans.treeId, treeId)),
      this.db.delete(bjEvents).where(eq(bjEvents.treeId, treeId)),
      this.db.delete(bjFamilyChildren).where(eq(bjFamilyChildren.treeId, treeId)),
      this.db.delete(bjFamilies).where(eq(bjFamilies.treeId, treeId)),
      this.db.delete(bjPlaces).where(eq(bjPlaces.treeId, treeId)),
      this.db.delete(bjPersons).where(eq(bjPersons.treeId, treeId)),
      this.db.delete(bjTrees).where(eq(bjTrees.id, treeId)),
    ];
    await this.db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  }

  /** Upsert baris yang berubah + catatan op_id + history, dalam satu `db.batch`. */
  async writePushChanges(write: PushWrite): Promise<void> {
    const { treeId, model, changed } = write;
    const statements: BatchItem<'sqlite'>[] = [];

    if (changed.tree) {
      statements.push(
        this.db
          .update(bjTrees)
          .set({ title: model.title, updatedAt: write.now })
          .where(eq(bjTrees.id, treeId)),
      );
    }

    for (const key of changed.persons) {
      const v = personToDb(treeId, model.persons.get(key)!);
      statements.push(
        this.db
          .insert(bjPersons)
          .values(v)
          .onConflictDoUpdate({ target: [bjPersons.treeId, bjPersons.id], set: v }),
      );
    }
    for (const key of changed.families) {
      const v = familyToDb(treeId, model.families.get(key)!);
      statements.push(
        this.db
          .insert(bjFamilies)
          .values(v)
          .onConflictDoUpdate({ target: [bjFamilies.treeId, bjFamilies.id], set: v }),
      );
    }
    for (const key of changed.links) {
      const v = linkToDb(treeId, model.links.get(key)!);
      statements.push(
        this.db
          .insert(bjFamilyChildren)
          .values(v)
          .onConflictDoUpdate({
            target: [bjFamilyChildren.treeId, bjFamilyChildren.familyId, bjFamilyChildren.personId],
            set: v,
          }),
      );
    }
    for (const key of changed.events) {
      const v = eventToDb(treeId, model.events.get(key)!);
      statements.push(
        this.db
          .insert(bjEvents)
          .values(v)
          .onConflictDoUpdate({ target: [bjEvents.treeId, bjEvents.id], set: v }),
      );
    }
    for (const key of changed.appellations) {
      const v = appellationToDb(treeId, model.appellations.get(key)!);
      statements.push(
        this.db
          .insert(bjPersonAppellations)
          .values(v)
          .onConflictDoUpdate({
            target: [bjPersonAppellations.treeId, bjPersonAppellations.id],
            set: v,
          }),
      );
    }
    for (const key of changed.person_titles) {
      const v = personTitleToDb(treeId, model.person_titles.get(key)!);
      statements.push(
        this.db
          .insert(bjPersonTitles)
          .values(v)
          .onConflictDoUpdate({
            target: [bjPersonTitles.treeId, bjPersonTitles.id],
            set: v,
          }),
      );
    }
    for (const key of changed.clans) {
      const v = clanToDb(treeId, model.clans.get(key)!);
      statements.push(
        this.db
          .insert(bjClans)
          .values(v)
          .onConflictDoUpdate({
            target: [bjClans.treeId, bjClans.id],
            set: v,
          }),
      );
    }
    for (const key of changed.person_clans) {
      const v = personClanToDb(treeId, model.person_clans.get(key)!);
      statements.push(
        this.db
          .insert(bjPersonClans)
          .values(v)
          .onConflictDoUpdate({
            target: [bjPersonClans.treeId, bjPersonClans.id],
            set: v,
          }),
      );
    }
    for (const rows of chunked(write.appliedOpIds, INSERT_CHUNK)) {
      statements.push(
        this.db.insert(bjAppliedOps).values(
          rows.map((opId) => ({ opId, treeId, rev: write.rev, createdAt: write.now })),
        ),
      );
    }
    for (const rows of chunked(write.history, INSERT_CHUNK)) {
      statements.push(
        this.db.insert(bjHistory).values(
          rows.map((h) => ({
            id: generateId(),
            treeId,
            entity: h.entity,
            entityId: h.entityId,
            rev: write.rev,
            op: h.op,
            beforeJson: h.before == null ? null : JSON.stringify(h.before),
            afterJson: h.after == null ? null : JSON.stringify(h.after),
            actorUserId: write.userId,
            at: write.now,
          })),
        ),
      );
    }
    if (statements.length === 0) return;
    await this.db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  }

  /** Semua tulisan snapshot dalam satu `db.batch` (transaksi libsql). */
  async insertSnapshot(write: SnapshotWrite): Promise<void> {
    const statements = [
      this.db.insert(bjTrees).values(write.tree),
      this.db.insert(bjTreeMembers).values(write.member),
      ...chunked(write.persons, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjPersons).values(rows),
      ),
      ...chunked(write.families, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjFamilies).values(rows),
      ),
      ...chunked(write.familyChildren, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjFamilyChildren).values(rows),
      ),
      ...chunked(write.events, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjEvents).values(rows),
      ),
      ...chunked(write.appellations, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjPersonAppellations).values(rows),
      ),
      ...chunked(write.personTitles, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjPersonTitles).values(rows),
      ),
      ...chunked(write.clans, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjClans).values(rows),
      ),
      ...chunked(write.personClans, INSERT_CHUNK).map((rows) =>
        this.db.insert(bjPersonClans).values(rows),
      ),
    ];
    type Statement = (typeof statements)[number];
    await this.db.batch(statements as unknown as [Statement, ...Statement[]]);
  }

  /** Anggota aktif (tanpa yang di-revoke) + profil publik + person ter-link. */
  async listMembers(treeId: string) {
    return this.db
      .select({
        userId: bjTreeMembers.userId,
        role: bjTreeMembers.role,
        joinedAt: bjTreeMembers.joinedAt,
        invitedBy: bjTreeMembers.invitedBy,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        linkedPersonId: bjPersons.id,
      })
      .from(bjTreeMembers)
      .leftJoin(users, eq(users.id, bjTreeMembers.userId))
      .leftJoin(
        bjPersons,
        and(
          eq(bjPersons.treeId, bjTreeMembers.treeId),
          eq(bjPersons.linkedUserId, bjTreeMembers.userId),
          isNull(bjPersons.deletedAt),
        ),
      )
      .where(and(eq(bjTreeMembers.treeId, treeId), isNull(bjTreeMembers.revokedAt)));
  }

  /**
   * Silsilah online di mana user anggota aktif. Satu query JOIN
   * (bukan N+1). Cap 100, terbaru dulu.
   */
  async listTreesForUser(userId: string) {
    return this.db
      .select({
        id: bjTrees.id,
        title: bjTrees.title,
        rev: bjTrees.rev,
        updatedAt: bjTrees.updatedAt,
        myRole: bjTreeMembers.role,
      })
      .from(bjTreeMembers)
      .innerJoin(bjTrees, eq(bjTrees.id, bjTreeMembers.treeId))
      .where(
        and(
          eq(bjTreeMembers.userId, userId),
          isNull(bjTreeMembers.revokedAt),
          isNull(bjTrees.deletedAt),
        ),
      )
      .orderBy(desc(bjTrees.updatedAt))
      .limit(100);
  }

  async findPerson(treeId: string, personId: string) {
    const [row] = await this.db
      .select({
        id: bjPersons.id,
        linkedUserId: bjPersons.linkedUserId,
        deletedAt: bjPersons.deletedAt,
        rev: bjPersons.rev,
      })
      .from(bjPersons)
      .where(and(eq(bjPersons.treeId, treeId), eq(bjPersons.id, personId)))
      .limit(1);
    return row ?? null;
  }

  async findPersonLinkedToUser(treeId: string, userId: string) {
    const [row] = await this.db
      .select({ id: bjPersons.id })
      .from(bjPersons)
      .where(
        and(
          eq(bjPersons.treeId, treeId),
          eq(bjPersons.linkedUserId, userId),
          isNull(bjPersons.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /**
   * Set/clear link profil pada person + bump rev pohon supaya pull melihat perubahan.
   * `linkedUserId = null` = unlink.
   */
  async setPersonLinkedUser(input: {
    treeId: string;
    personId: string;
    linkedUserId: string | null;
    actorUserId: string;
    at: string;
  }): Promise<{ rev: number }> {
    const tree = await this.findTree(input.treeId);
    if (!tree || tree.deletedAt) {
      throw new Error('TREE_NOT_FOUND');
    }
    const nextRev = tree.rev + 1;
    await this.db.batch([
      this.db
        .update(bjPersons)
        .set({
          linkedUserId: input.linkedUserId,
          updatedAt: input.at,
          updatedBy: input.actorUserId,
          rev: nextRev,
        })
        .where(
          and(
            eq(bjPersons.treeId, input.treeId),
            eq(bjPersons.id, input.personId),
            isNull(bjPersons.deletedAt),
          ),
        ),
      this.db
        .update(bjTrees)
        .set({ rev: nextRev, updatedAt: input.at })
        .where(eq(bjTrees.id, input.treeId)),
    ]);
    return { rev: nextRev };
  }

  /** Lepas semua link person ke user ini (saat revoke anggota). */
  async clearPersonLinksForUser(
    treeId: string,
    userId: string,
    actorUserId: string,
    at: string,
  ): Promise<void> {
    const linked = await this.db
      .select({ id: bjPersons.id })
      .from(bjPersons)
      .where(
        and(
          eq(bjPersons.treeId, treeId),
          eq(bjPersons.linkedUserId, userId),
          isNull(bjPersons.deletedAt),
        ),
      );
    if (linked.length === 0) return;
    const tree = await this.findTree(treeId);
    if (!tree || tree.deletedAt) return;
    let nextRev = tree.rev;
    const statements = [];
    for (const row of linked) {
      nextRev += 1;
      statements.push(
        this.db
          .update(bjPersons)
          .set({
            linkedUserId: null,
            updatedAt: at,
            updatedBy: actorUserId,
            rev: nextRev,
          })
          .where(and(eq(bjPersons.treeId, treeId), eq(bjPersons.id, row.id))),
      );
    }
    statements.push(
      this.db
        .update(bjTrees)
        .set({ rev: nextRev, updatedAt: at })
        .where(eq(bjTrees.id, treeId)),
    );
    type Statement = (typeof statements)[number];
    await this.db.batch(statements as unknown as [Statement, ...Statement[]]);
  }

  async insertInvite(row: typeof bjTreeInvites.$inferInsert): Promise<void> {
    await this.db.insert(bjTreeInvites).values(row);
  }

  async findInvite(token: string) {
    const [row] = await this.db
      .select()
      .from(bjTreeInvites)
      .where(eq(bjTreeInvites.token, token))
      .limit(1);
    return row ?? null;
  }

  async listInvites(treeId: string) {
    return this.db
      .select({
        token: bjTreeInvites.token,
        role: bjTreeInvites.role,
        createdBy: bjTreeInvites.createdBy,
        createdAt: bjTreeInvites.createdAt,
        expiresAt: bjTreeInvites.expiresAt,
        revokedAt: bjTreeInvites.revokedAt,
        inviteeUserId: bjTreeInvites.inviteeUserId,
      })
      .from(bjTreeInvites)
      .where(and(eq(bjTreeInvites.treeId, treeId), isNull(bjTreeInvites.revokedAt)));
  }

  /** Undangan terarah aktif untuk user (belum expired/revoked). Satu query. */
  async listPendingInvitesForUser(userId: string, nowIso: string) {
    return this.db
      .select({
        token: bjTreeInvites.token,
        role: bjTreeInvites.role,
        treeId: bjTreeInvites.treeId,
        treeTitle: bjTrees.title,
        createdBy: bjTreeInvites.createdBy,
        createdAt: bjTreeInvites.createdAt,
        expiresAt: bjTreeInvites.expiresAt,
        inviterUsername: users.username,
        inviterDisplayName: users.displayName,
        inviterAvatarUrl: users.avatarUrl,
      })
      .from(bjTreeInvites)
      .innerJoin(bjTrees, eq(bjTrees.id, bjTreeInvites.treeId))
      .leftJoin(users, eq(users.id, bjTreeInvites.createdBy))
      .where(
        and(
          eq(bjTreeInvites.inviteeUserId, userId),
          isNull(bjTreeInvites.revokedAt),
          isNull(bjTrees.deletedAt),
          gte(bjTreeInvites.expiresAt, nowIso),
        ),
      );
  }

  async findPublicUserByUsername(username: string) {
    const handle = username.trim().toLowerCase();
    if (!handle) return null;
    const [row] = await this.db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
      })
      .from(users)
      .where(and(eq(users.username, handle), isNull(users.deletedAt)))
      .limit(1);
    if (!row?.username || row.username === 'anonim') return null;
    return row;
  }

  async findActiveDirectedInvite(treeId: string, inviteeUserId: string) {
    const [row] = await this.db
      .select({ token: bjTreeInvites.token })
      .from(bjTreeInvites)
      .where(
        and(
          eq(bjTreeInvites.treeId, treeId),
          eq(bjTreeInvites.inviteeUserId, inviteeUserId),
          isNull(bjTreeInvites.revokedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async revokeInvite(token: string, at: string): Promise<boolean> {
    const result = await this.db
      .update(bjTreeInvites)
      .set({ revokedAt: at })
      .where(and(eq(bjTreeInvites.token, token), isNull(bjTreeInvites.revokedAt)));
    return (result.rowsAffected ?? 0) > 0;
  }

  /** Terima undangan: aktifkan anggota (insert atau clear revoke). Tidak pernah demote owner. */
  async upsertMember(row: {
    treeId: string;
    userId: string;
    role: 'editor' | 'viewer';
    invitedBy: string;
    joinedAt: string;
  }): Promise<void> {
    const tree = await this.findTree(row.treeId);
    if (tree?.ownerUserId === row.userId) {
      throw new ForbiddenError('ALREADY_OWNER', 'Kamu sudah pemilik silsilah ini.');
    }
    const [existing] = await this.db
      .select({ role: bjTreeMembers.role })
      .from(bjTreeMembers)
      .where(and(eq(bjTreeMembers.treeId, row.treeId), eq(bjTreeMembers.userId, row.userId)))
      .limit(1);
    if (existing?.role === 'owner') {
      throw new ForbiddenError('ALREADY_OWNER', 'Kamu sudah pemilik silsilah ini.');
    }
    if (existing) {
      await this.db
        .update(bjTreeMembers)
        .set({
          role: row.role,
          invitedBy: row.invitedBy,
          joinedAt: row.joinedAt,
          revokedAt: null,
        })
        .where(
          and(
            eq(bjTreeMembers.treeId, row.treeId),
            eq(bjTreeMembers.userId, row.userId),
            // Jangan sentuh baris owner meski race mengubah role di antara select/update.
            sql`${bjTreeMembers.role} != 'owner'`,
          ),
        );
      return;
    }
    await this.db.insert(bjTreeMembers).values({
      treeId: row.treeId,
      userId: row.userId,
      role: row.role,
      joinedAt: row.joinedAt,
      invitedBy: row.invitedBy,
      revokedAt: null,
    });
  }

  async revokeMember(treeId: string, userId: string, at: string): Promise<boolean> {
    const result = await this.db
      .update(bjTreeMembers)
      .set({ revokedAt: at })
      .where(
        and(
          eq(bjTreeMembers.treeId, treeId),
          eq(bjTreeMembers.userId, userId),
          isNull(bjTreeMembers.revokedAt),
        ),
      );
    return (result.rowsAffected ?? 0) > 0;
  }

  /**
   * Serah pemilik silsilah: `owner_user_id` + role membership dalam satu batch.
   * Pemilik lama jadi editor; penerima (anggota aktif) jadi owner.
   */
  async transferTreeOwnership(
    treeId: string,
    fromUserId: string,
    toUserId: string,
    now: string,
  ): Promise<boolean> {
    const tree = await this.findTree(treeId);
    if (!tree || tree.deletedAt || tree.ownerUserId !== fromUserId) return false;

    const [fromMember, toMember] = await Promise.all([
      this.findMembership(treeId, fromUserId),
      this.findMembership(treeId, toUserId),
    ]);
    if (!fromMember || fromMember.role !== 'owner') return false;
    if (!toMember || toMember.role === 'owner') return false;

    const [treeResult, fromResult, toResult] = await this.db.batch([
      this.db
        .update(bjTrees)
        .set({ ownerUserId: toUserId, updatedAt: now })
        .where(and(eq(bjTrees.id, treeId), eq(bjTrees.ownerUserId, fromUserId))),
      this.db
        .update(bjTreeMembers)
        .set({ role: 'editor' })
        .where(
          and(
            eq(bjTreeMembers.treeId, treeId),
            eq(bjTreeMembers.userId, fromUserId),
            eq(bjTreeMembers.role, 'owner'),
            isNull(bjTreeMembers.revokedAt),
          ),
        ),
      this.db
        .update(bjTreeMembers)
        .set({ role: 'owner' })
        .where(
          and(
            eq(bjTreeMembers.treeId, treeId),
            eq(bjTreeMembers.userId, toUserId),
            isNull(bjTreeMembers.revokedAt),
            sql`${bjTreeMembers.role} != 'owner'`,
          ),
        ),
    ]);

    const touched =
      (treeResult.rowsAffected ?? 0) > 0 &&
      (fromResult.rowsAffected ?? 0) > 0 &&
      (toResult.rowsAffected ?? 0) > 0;
    return touched;
  }

  /** Riwayat push, terbaru dulu. Retention default 180 hari. */
  async listHistory(
    treeId: string,
    opts: { entity?: string; entityId?: string; limit: number; sinceAt: string },
  ) {
    const conds = [eq(bjHistory.treeId, treeId), gte(bjHistory.at, opts.sinceAt)];
    if (opts.entity) conds.push(eq(bjHistory.entity, opts.entity));
    if (opts.entityId) conds.push(eq(bjHistory.entityId, opts.entityId));
    return this.db
      .select({
        id: bjHistory.id,
        entity: bjHistory.entity,
        entityId: bjHistory.entityId,
        rev: bjHistory.rev,
        op: bjHistory.op,
        beforeJson: bjHistory.beforeJson,
        afterJson: bjHistory.afterJson,
        actorUserId: bjHistory.actorUserId,
        at: bjHistory.at,
      })
      .from(bjHistory)
      .where(and(...conds))
      .orderBy(desc(bjHistory.at))
      .limit(opts.limit);
  }

  /** Semua baris aktif (bukan tombstone) untuk fork. */
  async loadActiveGraph(treeId: string) {
    const [tree] = await this.db
      .select()
      .from(bjTrees)
      .where(and(eq(bjTrees.id, treeId), isNull(bjTrees.deletedAt)))
      .limit(1);
    if (!tree) return null;
    const [persons, families, links, events, appellations, personTitles, clans, personClans, places] =
      await Promise.all([
        this.db
          .select()
          .from(bjPersons)
          .where(and(eq(bjPersons.treeId, treeId), isNull(bjPersons.deletedAt))),
        this.db
          .select()
          .from(bjFamilies)
          .where(and(eq(bjFamilies.treeId, treeId), isNull(bjFamilies.deletedAt))),
        this.db
          .select()
          .from(bjFamilyChildren)
          .where(and(eq(bjFamilyChildren.treeId, treeId), isNull(bjFamilyChildren.deletedAt))),
        this.db
          .select()
          .from(bjEvents)
          .where(and(eq(bjEvents.treeId, treeId), isNull(bjEvents.deletedAt))),
        this.db
          .select()
          .from(bjPersonAppellations)
          .where(
            and(eq(bjPersonAppellations.treeId, treeId), isNull(bjPersonAppellations.deletedAt)),
          ),
        this.db
          .select()
          .from(bjPersonTitles)
          .where(and(eq(bjPersonTitles.treeId, treeId), isNull(bjPersonTitles.deletedAt))),
        this.db
          .select()
          .from(bjClans)
          .where(and(eq(bjClans.treeId, treeId), isNull(bjClans.deletedAt))),
        this.db
          .select()
          .from(bjPersonClans)
          .where(and(eq(bjPersonClans.treeId, treeId), isNull(bjPersonClans.deletedAt))),
        this.db
          .select()
          .from(bjPlaces)
          .where(and(eq(bjPlaces.treeId, treeId), isNull(bjPlaces.deletedAt))),
      ]);
    return {
      tree,
      persons,
      families,
      links,
      events,
      appellations,
      personTitles,
      clans,
      personClans,
      places,
    };
  }

  async insertPlaces(rows: Array<typeof bjPlaces.$inferInsert>): Promise<void> {
    if (rows.length === 0) return;
    const statements = chunked(rows, INSERT_CHUNK).map((part) =>
      this.db.insert(bjPlaces).values(part),
    );
    // Drizzle insert builder ≠ BatchItem secara nominal; pola sama insertSnapshot.
    type Statement = (typeof statements)[number];
    await this.db.batch(statements as unknown as [Statement, ...Statement[]]);
  }

  async insertPublicShare(row: typeof bjPublicShares.$inferInsert): Promise<void> {
    await this.db.insert(bjPublicShares).values(row);
  }

  async listPublicShares(treeId: string) {
    return this.db
      .select()
      .from(bjPublicShares)
      .where(and(eq(bjPublicShares.treeId, treeId), isNull(bjPublicShares.revokedAt)))
      .orderBy(desc(bjPublicShares.createdAt));
  }

  async findPublicShareBySlug(slug: string) {
    const [row] = await this.db
      .select()
      .from(bjPublicShares)
      .where(and(eq(bjPublicShares.slug, slug), isNull(bjPublicShares.revokedAt)))
      .limit(1);
    return row ?? null;
  }

  async revokePublicShare(treeId: string, slug: string, at: string): Promise<boolean> {
    const result = await this.db
      .update(bjPublicShares)
      .set({ revokedAt: at })
      .where(
        and(
          eq(bjPublicShares.treeId, treeId),
          eq(bjPublicShares.slug, slug),
          isNull(bjPublicShares.revokedAt),
        ),
      );
    return (result.rowsAffected ?? 0) > 0;
  }
}
