import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';
import { isUniqueViolation } from '@/shared/database/drizzle/sqlite-errors';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import { generateId } from '@/shared/utils/ulid';
import {
  findViolation,
  type GraphFamily,
  type GraphState,
} from '../domain/graph-rules';
import {
  BJ_PULL_PAGE_ROWS,
  GRAPH_RULE_MESSAGES,
  OP_FIELDS,
  type OpEntity,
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
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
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
  const personTitleIds = new Set<string>();
  for (const t of body.person_titles) {
    if (personTitleIds.has(t.id)) throw new BadRequestError('DUPLICATE_ID', 'ID gelar adat ganda.');
    personTitleIds.add(t.id);
    if (!personIds.has(t.person_id)) {
      throw new BadRequestError('REFERENCE_NOT_FOUND', 'Gelar adat merujuk orang yang tidak ada.');
    }
  }
  const clanIds = new Set<string>();
  for (const c of body.clans) {
    if (clanIds.has(c.id)) throw new BadRequestError('DUPLICATE_ID', 'ID marga ganda.');
    clanIds.add(c.id);
  }
  const personClanIds = new Set<string>();
  for (const pc of body.person_clans) {
    if (personClanIds.has(pc.id)) throw new BadRequestError('DUPLICATE_ID', 'ID link marga ganda.');
    personClanIds.add(pc.id);
    if (!personIds.has(pc.person_id) || !clanIds.has(pc.clan_id)) {
      throw new BadRequestError('REFERENCE_NOT_FOUND', 'Link marga merujuk data yang tidak ada.');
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

/** Konflik LWW: hanya field yang bisa disync + nilai server untuk key yang sama. */
function wireConflictEntry(c: {
  entity: OpEntity;
  id: string;
  mine: Record<string, unknown>;
  theirs: unknown;
}) {
  const allowed = OP_FIELDS[c.entity] as readonly string[];
  const theirsRow =
    c.theirs && typeof c.theirs === 'object'
      ? (c.theirs as Record<string, unknown>)
      : {};
  const mineKeys = Object.keys(c.mine).filter((k) => allowed.includes(k));
  const rowRev = typeof theirsRow.rev === 'number' ? theirsRow.rev : 0;
  return {
    entity: c.entity,
    id: c.id,
    row_rev: rowRev,
    mine: Object.fromEntries(mineKeys.map((k) => [k, c.mine[k] as unknown])),
    theirs: Object.fromEntries(mineKeys.map((k) => [k, theirsRow[k] as unknown])),
  };
}

export class BejelujorSyncService {
  private readonly repo: BejelujorSyncRepository;
  private readonly now: () => string;
  private readonly pullPageRows: number;
  private readonly inbox?: RecordInboxNotificationUseCase;
  private readonly notifyUser?: NotifyUserUseCase;

  constructor(deps: BejelujorSyncServiceDeps) {
    this.repo = deps.repo;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.pullPageRows = deps.pullPageRows ?? BJ_PULL_PAGE_ROWS;
    this.inbox = deps.inbox;
    this.notifyUser = deps.notifyUser;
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
    const personTitleIds = body.ops
      .filter((o) => o.entity === 'person_title' && o.id)
      .map((o) => o.id!);
    const clanIdSet = new Set<string>();
    for (const o of body.ops) {
      if (o.entity === 'clan' && o.id) clanIdSet.add(o.id);
      if (o.entity === 'person_clan' && o.fields?.clan_id && typeof o.fields.clan_id === 'string') {
        clanIdSet.add(o.fields.clan_id);
      }
    }
    const clanIds = [...clanIdSet];
    const personClanIds = body.ops
      .filter((o) => o.entity === 'person_clan' && o.id)
      .map((o) => o.id!);

    for (let attempt = 1; attempt <= PUSH_MAX_ATTEMPTS; attempt++) {
      const state = await this.repo.loadPushState(
        treeId,
        userId,
        opIds,
        eventIds,
        appellationIds,
        personTitleIds,
        clanIds,
        personClanIds,
      );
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
      const conflicted = result.conflicted
        .map((c) => wireConflictEntry(c))
        .filter((c) => Object.keys(c.mine).length > 0);
      const writes = [
        ...(result.changed.tree ? ['tree'] : []),
        ...result.changed.persons,
        ...result.changed.families,
        ...result.changed.links,
        ...result.changed.events,
        ...result.changed.appellations,
        ...result.changed.person_titles,
        ...result.changed.clans,
        ...result.changed.person_clans,
      ];
      if (writes.length === 0) {
        return { rev: oldRev, applied, rejected, conflicted };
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
        history: result.history,
      });
      return { rev: newRev, applied, rejected, conflicted };
    }
    throw new ConflictError(
      'REV_CONFLICT',
      'Silsilah sedang diubah orang lain. Coba kirim lagi sebentar lagi.',
    );
  }

  /**
   * Riwayat edit (Phase 5B). Anggota aktif. Retention 180 hari.
   */
  async listHistory(
    userId: string,
    treeId: string,
    query: { entity?: string; entity_id?: string; limit?: number },
  ) {
    const membership = await this.repo.findMembership(treeId, userId);
    if (!membership) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
    const sinceAt = new Date(Date.parse(this.now()) - 180 * 24 * 60 * 60 * 1000).toISOString();
    const rows = await this.repo.listHistory(treeId, {
      entity: query.entity,
      entityId: query.entity_id,
      limit,
      sinceAt,
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        entity: r.entity,
        entity_id: r.entityId,
        rev: r.rev,
        op: r.op,
        before: r.beforeJson ? (JSON.parse(r.beforeJson) as unknown) : null,
        after: r.afterJson ? (JSON.parse(r.afterJson) as unknown) : null,
        actor_user_id: r.actorUserId,
        at: r.at,
      })),
    };
  }

  /** Hard-delete silsilah untuk semua anggota. Hanya owner. */
  async deleteTree(userId: string, treeId: string): Promise<{ id: string }> {
    const membership = await this.repo.findMembership(treeId, userId);
    if (!membership) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    if (membership.role !== 'owner') {
      throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya pemilik yang bisa menghapus silsilah.');
    }
    const title = membership.title;
    const members = await this.repo.listMembers(treeId);
    await this.repo.hardDeleteTree(treeId, this.now());
    await this.notifyTreeDeleted(
      userId,
      treeId,
      title,
      members.map((m) => m.userId),
    );
    return { id: treeId };
  }

  /**
   * Salinan mandiri: ID baru, pemanggil jadi owner. Media Cloudinary tidak
   * ikut disalin (teks + relasi saja).
   */
  async forkTree(userId: string, sourceTreeId: string): Promise<{ id: string; rev: number }> {
    const membership = await this.repo.findMembership(sourceTreeId, userId);
    if (!membership) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    const graph = await this.repo.loadActiveGraph(sourceTreeId);
    if (!graph) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');

    const now = this.now();
    const newTreeId = generateId();
    const personMap = new Map(graph.persons.map((p) => [p.id, generateId()]));
    const familyMap = new Map(graph.families.map((f) => [f.id, generateId()]));
    const clanMap = new Map(graph.clans.map((c) => [c.id, generateId()]));
    const placeMap = new Map(graph.places.map((p) => [p.id, generateId()]));
    const mapPerson = (id: string | null) => (id ? (personMap.get(id) ?? null) : null);
    const mapFamily = (id: string | null) => (id ? (familyMap.get(id) ?? null) : null);
    const mapPlace = (id: string | null) => (id ? (placeMap.get(id) ?? null) : null);

    await this.repo.insertSnapshot({
      tree: {
        id: newTreeId,
        title: `${graph.tree.title} (salinan)`,
        ownerUserId: userId,
        rev: 1,
        createdAt: now,
        updatedAt: now,
      },
      member: { treeId: newTreeId, userId, role: 'owner', joinedAt: now },
      persons: graph.persons.map((p) => ({
        id: personMap.get(p.id)!,
        treeId: newTreeId,
        name: p.name,
        given: p.given,
        surname: p.surname,
        prefix: p.prefix,
        suffix: p.suffix,
        nickname: p.nickname,
        sex: p.sex,
        isLiving: p.isLiving,
        notes: p.notes,
        // Link profil tidak ikut fork (anggota pohon baru beda).
        linkedUserId: null,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
      families: graph.families.map((f) => ({
        id: familyMap.get(f.id)!,
        treeId: newTreeId,
        partner1Id: mapPerson(f.partner1Id),
        partner2Id: mapPerson(f.partner2Id),
        relationStatus: f.relationStatus,
        marriageKind: f.marriageKind ?? null,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
      familyChildren: graph.links.map((l) => ({
        treeId: newTreeId,
        familyId: familyMap.get(l.familyId)!,
        personId: personMap.get(l.personId)!,
        pedigree: l.pedigree,
        sortOrder: l.sortOrder,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
      events: graph.events.map((e) => ({
        id: generateId(),
        treeId: newTreeId,
        personId: mapPerson(e.personId),
        familyId: mapFamily(e.familyId),
        type: e.type,
        title: e.title ?? null,
        dateText: e.dateText,
        dateKind: e.dateKind,
        dateFrom: e.dateFrom,
        dateTo: e.dateTo,
        place: e.place,
        placeId: mapPlace(e.placeId),
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
      appellations: graph.appellations.map((a) => ({
        id: generateId(),
        treeId: newTreeId,
        personId: personMap.get(a.personId)!,
        value: a.value,
        sortOrder: a.sortOrder,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
      personTitles: graph.personTitles.map((t) => ({
        id: generateId(),
        treeId: newTreeId,
        personId: personMap.get(t.personId)!,
        title: t.title,
        grantedBy: t.grantedBy ?? null,
        note: t.note ?? null,
        sortOrder: t.sortOrder,
        dateText: t.dateText ?? null,
        dateKind: t.dateKind ?? null,
        dateFrom: t.dateFrom ?? null,
        dateTo: t.dateTo ?? null,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
      clans: graph.clans.map((c) => ({
        id: clanMap.get(c.id)!,
        treeId: newTreeId,
        name: c.name,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
      personClans: graph.personClans.map((pc) => ({
        id: generateId(),
        treeId: newTreeId,
        personId: personMap.get(pc.personId)!,
        clanId: clanMap.get(pc.clanId)!,
        acquiredKind: pc.acquiredKind,
        sortOrder: pc.sortOrder,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
    });
    await this.repo.insertPlaces(
      graph.places.map((p) => ({
        id: placeMap.get(p.id)!,
        treeId: newTreeId,
        displayName: p.displayName,
        shortLabel: p.shortLabel,
        lat: p.lat,
        lng: p.lng,
        countryCode: p.countryCode,
        admin1: p.admin1,
        admin2: p.admin2,
        osmType: p.osmType,
        osmId: p.osmId,
        updatedAt: now,
        rev: 1,
        updatedBy: userId,
      })),
    );
    return { id: newTreeId, rev: 1 };
  }

  private async notifyTreeDeleted(
    actorId: string,
    treeId: string,
    title: string,
    memberIds: string[],
  ): Promise<void> {
    const recipients = memberIds.filter((id) => id !== actorId);
    await Promise.all(
      recipients.map(async (userId) => {
        if (this.inbox) {
          await this.inbox.execute({
            userId,
            actorId,
            type: 'bejelujor_tree_deleted',
            targetKind: 'bejelujor_tree',
            targetId: treeId,
            actionKind: 'bejelujor_tree',
            actionValue: '/bejelujor',
            title: 'Silsilah bersama dihapus',
            body: `Silsilah "${title}" dihapus dari cloud. Sync ke akun ini sudah tidak tersedia.`,
          });
        }
        if (this.notifyUser) {
          try {
            await this.notifyUser.execute({
              userId,
              actorId,
              title: 'Silsilah bersama dihapus',
              body: `Silsilah "${title}" dihapus dari cloud.`,
              data: {
                target_kind: 'bejelujor_tree',
                target_id: treeId,
                action_kind: 'bejelujor_tree',
              },
            });
          } catch {
            // Best-effort push.
          }
        }
      }),
    );
  }

  /**
   * Rev tree saja (1 query keanggotaan). Untuk indikator "ada perubahan"
   * tanpa unduh baris. Non-anggota / tree hilang = 404.
   */
  async getRev(userId: string, treeId: string): Promise<{ rev: number }> {
    const membership = await this.repo.findMembership(treeId, userId);
    if (!membership) {
      throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    }
    return { rev: membership.rev };
  }

  /** Daftar silsilah online milik user (anggota aktif). Untuk rehydrate cache mobile. */
  async listMyTrees(userId: string) {
    const rows = await this.repo.listTreesForUser(userId);
    return {
      trees: rows.map((r) => ({
        id: r.id,
        title: r.title,
        my_role: r.myRole,
        rev: r.rev,
        updated_at: r.updatedAt,
      })),
    };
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
        person_titles: raw.personTitles,
        clans: raw.clans,
        person_clans: raw.personClans,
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
        linked_user_id: p.linkedUserId ?? null,
        updated_at: p.updatedAt,
        ...wireCommon(p),
      })),
      families: page.tables.families.map((f) => ({
        id: f.id,
        partner1_id: f.partner1Id,
        partner2_id: f.partner2Id,
        relation_status: f.relationStatus,
        marriage_kind: f.marriageKind ?? null,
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
        title: e.title ?? null,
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
      person_titles: page.tables.person_titles.map((t) => ({
        id: t.id,
        person_id: t.personId,
        title: t.title,
        granted_by: t.grantedBy ?? null,
        note: t.note ?? null,
        sort_order: t.sortOrder,
        date_text: t.dateText ?? null,
        date_kind: t.dateKind ?? null,
        date_from: t.dateFrom ?? null,
        date_to: t.dateTo ?? null,
        updated_at: t.updatedAt,
        ...wireCommon(t),
      })),
      clans: page.tables.clans.map((c) => ({
        id: c.id,
        name: c.name,
        updated_at: c.updatedAt,
        ...wireCommon(c),
      })),
      person_clans: page.tables.person_clans.map((pc) => ({
        id: pc.id,
        person_id: pc.personId,
        clan_id: pc.clanId,
        acquired_kind: pc.acquiredKind,
        sort_order: pc.sortOrder,
        updated_at: pc.updatedAt,
        ...wireCommon(pc),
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
          linkedUserId: null,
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
          marriageKind: f.marriage_kind ?? null,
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
          title: e.title ?? null,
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
        personTitles: body.person_titles.map((t) => ({
          id: t.id,
          treeId,
          personId: t.person_id,
          title: t.title,
          grantedBy: t.granted_by ?? null,
          note: t.note ?? null,
          sortOrder: t.sort_order,
          dateText: t.date_text ?? null,
          dateKind: t.date_kind ?? null,
          dateFrom: t.date_from ?? null,
          dateTo: t.date_to ?? null,
          updatedAt: t.updated_at,
          rev: 1,
          updatedBy: userId,
        })),
        clans: body.clans.map((c) => ({
          id: c.id,
          treeId,
          name: c.name,
          updatedAt: c.updated_at,
          rev: 1,
          updatedBy: userId,
        })),
        personClans: body.person_clans.map((pc) => ({
          id: pc.id,
          treeId,
          personId: pc.person_id,
          clanId: pc.clan_id,
          acquiredKind: pc.acquired_kind,
          sortOrder: pc.sort_order,
          updatedAt: pc.updated_at,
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
