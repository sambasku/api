import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';
import { isUniqueViolation } from '@/shared/database/drizzle/sqlite-errors';
import {
  findViolation,
  type GraphFamily,
  type GraphState,
} from '../domain/graph-rules';
import {
  BJ_PULL_PAGE_ROWS,
  GRAPH_RULE_MESSAGES,
  type OpsBody,
  type SnapshotBody,
} from '../domain/ops';
import { applyOps } from '../domain/push-apply';
import { cutAtRevBoundary } from '../domain/pull-page';
import type { BejelujorSyncRepository } from '../infrastructure/bejelujor-sync.repository';

export interface BejelujorSyncServiceDeps {
  repo: BejelujorSyncRepository;
  now?: () => string;
  /** Default BJ_PULL_PAGE_ROWS. Tes memakai nilai kecil. */
  pullPageRows?: number;
}

/** Referensi harus menunjuk baris yang ada di snapshot yang sama. ID ganda ditolak. */
function assertSnapshotIntegrity(body: SnapshotBody): void {
  const personIds = new Set<string>();
  for (const p of body.persons) {
    if (personIds.has(p.id)) throw new BadRequestError('DUPLICATE_ID', 'ID orang ganda.');
    personIds.add(p.id);
  }
  const familyIds = new Set<string>();
  for (const f of body.families) {
    if (familyIds.has(f.id)) throw new BadRequestError('DUPLICATE_ID', 'ID keluarga ganda.');
    familyIds.add(f.id);
    for (const pid of [f.partner1_id, f.partner2_id]) {
      if (pid && !personIds.has(pid)) {
        throw new BadRequestError('REFERENCE_NOT_FOUND', 'Pasangan belum ada di silsilah.');
      }
    }
  }
  const links = new Set<string>();
  for (const l of body.family_children) {
    const key = `${l.family_id}|${l.person_id}`;
    if (links.has(key)) throw new BadRequestError('DUPLICATE_ID', 'Relasi anak ganda.');
    links.add(key);
    if (!familyIds.has(l.family_id) || !personIds.has(l.person_id)) {
      throw new BadRequestError('REFERENCE_NOT_FOUND', 'Relasi anak merujuk data yang tidak ada.');
    }
  }
  const eventIds = new Set<string>();
  for (const e of body.events) {
    if (eventIds.has(e.id)) throw new BadRequestError('DUPLICATE_ID', 'ID peristiwa ganda.');
    eventIds.add(e.id);
    if ((e.person_id && !personIds.has(e.person_id)) || (e.family_id && !familyIds.has(e.family_id))) {
      throw new BadRequestError('REFERENCE_NOT_FOUND', 'Peristiwa merujuk data yang tidak ada.');
    }
  }
  const appellationIds = new Set<string>();
  for (const a of body.person_appellations) {
    if (appellationIds.has(a.id)) throw new BadRequestError('DUPLICATE_ID', 'ID petuturan ganda.');
    appellationIds.add(a.id);
    if (!personIds.has(a.person_id)) {
      throw new BadRequestError('REFERENCE_NOT_FOUND', 'Petuturan merujuk orang yang tidak ada.');
    }
  }
}

/** Aturan graph atas state lengkap snapshot. Pelanggaran pertama menggagalkan semuanya. */
function assertSnapshotGraph(body: SnapshotBody): void {
  const families = new Map<string, GraphFamily>();
  for (const f of body.families) {
    families.set(f.id, { id: f.id, partner1Id: f.partner1_id, partner2Id: f.partner2_id });
  }
  const state: GraphState = {
    families,
    childLinks: body.family_children.map((l) => ({ familyId: l.family_id, personId: l.person_id })),
  };
  for (const f of families.values()) {
    const code = findViolation(state, { kind: 'family', familyId: f.id });
    if (code) throw new BadRequestError(code, GRAPH_RULE_MESSAGES[code]);
  }
  for (const l of state.childLinks) {
    const code = findViolation(state, { kind: 'family_child', familyId: l.familyId, personId: l.personId });
    if (code) throw new BadRequestError(code, GRAPH_RULE_MESSAGES[code]);
  }
}

/** Role yang boleh menulis. Phase 3 hanya owner; editor ikut di phase 4. */
const WRITER_ROLES: ReadonlyArray<string> = ['owner', 'editor'];
const PUSH_MAX_ATTEMPTS = 3;

function wireCommon(r: { rev: number; updatedBy: string | null; deletedAt: string | null }) {
  return { rev: r.rev, updated_by: r.updatedBy, deleted_at: r.deletedAt };
}

export class BejelujorSyncService {
  private readonly repo: BejelujorSyncRepository;
  private readonly now: () => string;
  private readonly pullPageRows: number;

  constructor(deps: BejelujorSyncServiceDeps) {
    this.repo = deps.repo;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.pullPageRows = deps.pullPageRows ?? BJ_PULL_PAGE_ROWS;
  }

  /**
   * Terapkan antrean op dari klien. Satu batch load (1 subrequest), penerapan
   * di memori, bump rev bersyarat (1), tulis batch (1). Total 3 subrequest.
   * Kalau bump kalah balapan dengan push lain, muat ulang dan coba lagi.
   */
  async push(userId: string, treeId: string, body: OpsBody) {
    const opIds = body.ops.map((o) => o.op_id);
    const eventIds = body.ops.filter((o) => o.entity === 'event' && o.id).map((o) => o.id!);
    const appellationIds = body.ops
      .filter((o) => o.entity === 'appellation' && o.id)
      .map((o) => o.id!);

    for (let attempt = 1; attempt <= PUSH_MAX_ATTEMPTS; attempt++) {
      const state = await this.repo.loadPushState(treeId, userId, opIds, eventIds, appellationIds);
      if (!state.membership) {
        throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
      }
      if (!WRITER_ROLES.includes(state.membership.role)) {
        throw new ForbiddenError('FORBIDDEN_ROLE', 'Peran kamu hanya bisa melihat silsilah ini.');
      }

      const oldRev = state.membership.rev;
      const newRev = oldRev + 1;
      const now = this.now();
      const result = applyOps(
        state.model,
        body.ops,
        { userId, now, rev: newRev },
        state.appliedOpIds,
      );

      const applied = result.results.filter((r) => r.code === null).map((r) => r.op_id);
      const rejected = result.results
        .filter((r) => r.code !== null)
        .map((r) => ({ op_id: r.op_id, code: r.code! }));
      const writes = [
        ...(result.changed.tree ? ['tree'] : []),
        ...result.changed.persons,
        ...result.changed.families,
        ...result.changed.links,
        ...result.changed.events,
        ...result.changed.appellations,
      ];
      if (writes.length === 0) {
        return { rev: oldRev, applied, rejected };
      }

      const bumped = await this.repo.bumpTreeRev(treeId, oldRev, newRev, now);
      if (!bumped) continue;

      const appliedNow = result.results
        .filter((r) => r.code === null && r.changed)
        .map((r) => r.op_id);
      await this.repo.writePushChanges({
        treeId,
        rev: newRev,
        userId,
        now,
        model: state.model,
        changed: result.changed,
        appliedOpIds: appliedNow,
      });
      return { rev: newRev, applied, rejected };
    }
    throw new ConflictError(
      'REV_CONFLICT',
      'Silsilah sedang diubah orang lain. Coba kirim lagi sebentar lagi.',
    );
  }

  /** Hapus silsilah untuk semua anggota. Hanya owner. */
  async deleteTree(userId: string, treeId: string): Promise<{ id: string }> {
    const membership = await this.repo.findMembership(treeId, userId);
    if (!membership) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    if (membership.role !== 'owner') {
      throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya pemilik yang bisa menghapus silsilah.');
    }
    await this.repo.softDeleteTree(treeId, this.now());
    return { id: treeId };
  }

  /**
   * Baris dengan rev > since (termasuk tombstone). Non-anggota dan tree yang
   * dihapus sama-sama 404 supaya keberadaan silsilah tidak bocor.
   */
  async pull(userId: string, treeId: string, since: number) {
    const membership = await this.repo.findMembership(treeId, userId);
    if (!membership) {
      throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    }
    const raw = await this.repo.pullBatch(treeId, since, this.pullPageRows + 1);
    const page = cutAtRevBoundary(
      {
        persons: raw.persons,
        families: raw.families,
        family_children: raw.familyChildren,
        events: raw.events,
        person_appellations: raw.appellations,
      },
      this.pullPageRows,
      since,
    );
    return {
      rev: membership.rev,
      my_role: membership.role,
      // Judul selalu ikut (satu nilai, bukan baris ber-rev), jadi klien
      // cukup menerapkannya di halaman terakhir.
      title: membership.title,
      has_more: page.nextSince !== null,
      next_since: page.nextSince,
      persons: page.tables.persons.map((p) => ({
        id: p.id,
        name: p.name,
        given: p.given ?? null,
        surname: p.surname ?? null,
        prefix: p.prefix ?? null,
        suffix: p.suffix ?? null,
        nickname: p.nickname ?? null,
        sex: p.sex,
        is_living: p.isLiving,
        notes: p.notes,
        updated_at: p.updatedAt,
        ...wireCommon(p),
      })),
      families: page.tables.families.map((f) => ({
        id: f.id,
        partner1_id: f.partner1Id,
        partner2_id: f.partner2Id,
        relation_status: f.relationStatus,
        updated_at: f.updatedAt,
        ...wireCommon(f),
      })),
      family_children: page.tables.family_children.map((l) => ({
        family_id: l.familyId,
        person_id: l.personId,
        pedigree: l.pedigree,
        sort_order: l.sortOrder,
        updated_at: l.updatedAt,
        ...wireCommon(l),
      })),
      events: page.tables.events.map((e) => ({
        id: e.id,
        person_id: e.personId,
        family_id: e.familyId,
        type: e.type,
        date_text: e.dateText,
        date_kind: e.dateKind ?? null,
        date_from: e.dateFrom ?? null,
        date_to: e.dateTo ?? null,
        place: e.place,
        updated_at: e.updatedAt,
        ...wireCommon(e),
      })),
      person_appellations: page.tables.person_appellations.map((a) => ({
        id: a.id,
        person_id: a.personId,
        value: a.value,
        sort_order: a.sortOrder,
        updated_at: a.updatedAt,
        ...wireCommon(a),
      })),
    };
  }

  /**
   * Naikkan silsilah lokal jadi online. Id silsilah tetap dari mobile (ULID),
   * jadi tidak ada remap. Id yang sudah ada dibalas TREE_EXISTS (untuk pemilik
   * yang sama mobile lalu pull; untuk orang lain tidak membocorkan isi).
   */
  async createFromSnapshot(userId: string, body: SnapshotBody): Promise<{ id: string; rev: number }> {
    if (await this.repo.findTree(body.tree.id)) {
      throw new ConflictError('TREE_EXISTS', 'Silsilah ini sudah ada di server.');
    }
    assertSnapshotIntegrity(body);
    assertSnapshotGraph(body);

    const now = this.now();
    const treeId = body.tree.id;
    try {
      await this.repo.insertSnapshot({
        tree: {
          id: treeId,
          title: body.tree.title,
          ownerUserId: userId,
          rev: 1,
          createdAt: now,
          updatedAt: now,
        },
        member: { treeId, userId, role: 'owner', joinedAt: now },
        persons: body.persons.map((p) => ({
          id: p.id,
          treeId,
          name: p.name,
          given: p.given ?? null,
          surname: p.surname ?? null,
          prefix: p.prefix ?? null,
          suffix: p.suffix ?? null,
          nickname: p.nickname ?? null,
          sex: p.sex,
          isLiving: p.is_living,
          notes: p.notes,
          updatedAt: p.updated_at,
          rev: 1,
          updatedBy: userId,
        })),
        families: body.families.map((f) => ({
          id: f.id,
          treeId,
          partner1Id: f.partner1_id,
          partner2Id: f.partner2_id,
          relationStatus: f.relation_status,
          updatedAt: f.updated_at,
          rev: 1,
          updatedBy: userId,
        })),
        familyChildren: body.family_children.map((l) => ({
          treeId,
          familyId: l.family_id,
          personId: l.person_id,
          pedigree: l.pedigree,
          sortOrder: l.sort_order,
          updatedAt: now,
          rev: 1,
          updatedBy: userId,
        })),
        events: body.events.map((e) => ({
          id: e.id,
          treeId,
          personId: e.person_id,
          familyId: e.family_id,
          type: e.type,
          dateText: e.date_text,
          dateKind: e.date_kind ?? null,
          dateFrom: e.date_from ?? null,
          dateTo: e.date_to ?? null,
          place: e.place,
          updatedAt: e.updated_at,
          rev: 1,
          updatedBy: userId,
        })),
        appellations: body.person_appellations.map((a) => ({
          id: a.id,
          treeId,
          personId: a.person_id,
          value: a.value,
          sortOrder: a.sort_order,
          updatedAt: a.updated_at,
          rev: 1,
          updatedBy: userId,
        })),
      });
    } catch (err) {
      // Dua permintaan snapshot berbarengan: yang kalah dapat TREE_EXISTS.
      if (isUniqueViolation(err)) {
        throw new ConflictError('TREE_EXISTS', 'Silsilah ini sudah ada di server.');
      }
      throw err;
    }
    return { id: treeId, rev: 1 };
  }
}
