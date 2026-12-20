// Penerapan op push ke state silsilah di memori. Fungsi murni: tidak menyentuh DB.
//
// Aturan:
// - Satu op menyentuh tepat satu baris, jadi penolakan cukup mengembalikan baris lama.
// - Konflik per kolom: patch hanya menimpa kolom yang ada di `fields`, urutan server menang.
//   `base_rev` dari klien tidak dipakai untuk menolak.
// - Hapus = tombstone (deleted_at). Hapus ulang dianggap sudah beres (idempoten).
// - Upsert ke baris tombstone ditolak ENTITY_DELETED, kecuali relasi anak
//   (family_child) yang dihidupkan lagi: itu relasi baru dengan pasangan kunci yang sama.

import {
  findViolation,
  type GraphFamily,
  type GraphRuleCode,
  type GraphState,
} from './graph-rules';
import { BJ_ULID_RE, type OpEntity, type SyncOp } from './ops';

export interface BaseRow {
  rev: number;
  updated_by: string | null;
  updated_at: string;
  deleted_at: string | null;
}
export interface PersonRow extends BaseRow {
  id: string;
  name: string | null;
  given: string | null;
  surname: string | null;
  prefix: string | null;
  suffix: string | null;
  nickname: string | null;
  sex: 'M' | 'F' | 'U';
  is_living: 0 | 1 | null;
  notes: string | null;
  /** Server-managed; bukan OP_FIELDS. Dipertahankan saat push agar tidak tertimpa. */
  linked_user_id: string | null;
}
export interface FamilyRow extends BaseRow {
  id: string;
  partner1_id: string | null;
  partner2_id: string | null;
  relation_status: string | null;
  marriage_kind: string | null;
}
export interface LinkRow extends BaseRow {
  family_id: string;
  person_id: string;
  pedigree: string;
  sort_order: number;
}
export interface EventRow extends BaseRow {
  id: string;
  person_id: string | null;
  family_id: string | null;
  type: string;
  title: string | null;
  date_text: string | null;
  date_kind: string | null;
  date_from: string | null;
  date_to: string | null;
  place: string | null;
}
export interface AppellationRow extends BaseRow {
  id: string;
  person_id: string;
  value: string;
  sort_order: number;
}
export interface PersonTitleRow extends BaseRow {
  id: string;
  person_id: string;
  title: string;
  granted_by: string | null;
  note: string | null;
  sort_order: number;
  date_text: string | null;
  date_kind: string | null;
  date_from: string | null;
  date_to: string | null;
}
export interface ClanRow extends BaseRow {
  id: string;
  name: string;
}
export interface PersonClanRow extends BaseRow {
  id: string;
  person_id: string;
  clan_id: string;
  acquired_kind: 'birth' | 'marriage' | 'adoption';
  sort_order: number;
}

export interface SyncModel {
  /** Silsilah yang sedang dipush. Op `tree` harus menunjuk id ini. */
  treeId: string;
  /** Judul silsilah saat ini. Diubah lewat op `tree` (field `title`). */
  title: string;
  persons: Map<string, PersonRow>;
  families: Map<string, FamilyRow>;
  /** Kunci `${family_id}|${person_id}` */
  links: Map<string, LinkRow>;
  events: Map<string, EventRow>;
  appellations: Map<string, AppellationRow>;
  person_titles: Map<string, PersonTitleRow>;
  clans: Map<string, ClanRow>;
  person_clans: Map<string, PersonClanRow>;
}

export type OpRejectCode =
  | 'ENTITY_DELETED'
  | 'ENTITY_NOT_FOUND'
  | 'REFERENCE_NOT_FOUND'
  | 'INVALID_FIELD'
  | 'FIELD_REQUIRED'
  | GraphRuleCode;

export interface ApplyContext {
  userId: string;
  now: string;
  /** rev yang akan dipakai kalau push ini benar-benar menulis. */
  rev: number;
}

export interface OpResult {
  op_id: string;
  code: OpRejectCode | null;
  /** True kalau baris benar-benar berubah (bukan no-op). */
  changed: boolean;
  /** Sudah pernah diterapkan (idempoten). Tidak perlu dicatat lagi. */
  duplicate: boolean;
}

/** Snapshot audit untuk satu op applied (Phase 5A). */
export interface HistoryEntry {
  entity: OpEntity;
  entityId: string;
  op: 'create' | 'update' | 'delete';
  before: unknown | null;
  after: unknown | null;
}

/** Konflik LWW terlihat: base_rev klien < rev server, apply tetap jalan (Phase 5C). */
export interface ConflictEntry {
  entity: OpEntity;
  id: string;
  /** Field yang dikirim klien (patch). */
  mine: Record<string, unknown>;
  /** Baris server sebelum patch. */
  theirs: unknown;
}

export interface ApplyResult {
  results: OpResult[];
  /** Kunci baris yang berubah, per tabel. */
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
  /** Satu entri per op yang benar-benar menulis. */
  history: HistoryEntry[];
  conflicted: ConflictEntry[];
}

const ulidOrNull = (v: unknown) => v === null || (typeof v === 'string' && BJ_ULID_RE.test(v));
const textOrNull = (max: number) => (v: unknown) =>
  v === null || (typeof v === 'string' && v.length <= max);

const DATE_KINDS = new Set([
  'exact',
  'about',
  'before',
  'after',
  'between',
  'range',
  'estimated',
  'calculated',
]);
/** ISO partial: YYYY | YYYY-MM | YYYY-MM-DD. */
const ISO_PARTIAL_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const isoPartialOrNull = (v: unknown) =>
  v === null || (typeof v === 'string' && (v.length === 0 || ISO_PARTIAL_RE.test(v)));

const COLUMN_RULES: Record<string, (v: unknown) => boolean> = {
  // Dipakai tree (wajib non-kosong di op tree) dan event.title (nullable GEDCOM TYPE).
  title: (v) =>
    v === null ||
    (typeof v === 'string' && v.trim().length > 0 && v.length <= 120),
  name: textOrNull(200),
  given: textOrNull(100),
  surname: textOrNull(100),
  prefix: textOrNull(60),
  suffix: textOrNull(60),
  nickname: textOrNull(100),
  sex: (v) => v === 'M' || v === 'F' || v === 'U',
  is_living: (v) => v === 0 || v === 1 || v === null,
  notes: textOrNull(5000),
  partner1_id: ulidOrNull,
  partner2_id: ulidOrNull,
  relation_status: textOrNull(40),
  marriage_kind: (v) =>
    v === null ||
    v === 'resmi' ||
    v === 'adat' ||
    v === 'siri' ||
    v === 'kawin_lari' ||
    v === 'tidak_tercatat',
  person_id: ulidOrNull,
  family_id: ulidOrNull,
  pedigree: (v) => typeof v === 'string' && v.length > 0 && v.length <= 20,
  sort_order: (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000,
  type: (v) => typeof v === 'string' && v.length > 0 && v.length <= 40,
  date_text: textOrNull(100),
  date_kind: (v) => v === null || (typeof v === 'string' && DATE_KINDS.has(v)),
  date_from: isoPartialOrNull,
  date_to: isoPartialOrNull,
  place: textOrNull(200),
  // Appellation: wajib non-null, maks 60 char, non-kosong setelah trim.
  value: (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 60,
  // Person title: pemberi gelar + catatan opsional.
  granted_by: textOrNull(200),
  note: textOrNull(2000),
  // Clan / person_clan (Phase 6D).
  clan_id: ulidOrNull,
  acquired_kind: (v) => v === 'birth' || v === 'marriage' || v === 'adoption',
};

function fieldsValid(fields: Record<string, unknown>): boolean {
  return Object.entries(fields).every(([k, v]) => COLUMN_RULES[k]?.(v) ?? false);
}

function keyOf(op: SyncOp): string {
  if (op.entity === 'family_child') return `${op.family_id}|${op.person_id}`;
  return op.id!;
}

type AnyRow =
  | PersonRow
  | FamilyRow
  | LinkRow
  | EventRow
  | AppellationRow
  | PersonTitleRow
  | ClanRow
  | PersonClanRow;

function mapOf(model: SyncModel, entity: OpEntity): Map<string, AnyRow> {
  switch (entity) {
    case 'tree':
      throw new Error('op tree tidak disimpan sebagai baris');
    case 'person':
      return model.persons as Map<string, AnyRow>;
    case 'family':
      return model.families as Map<string, AnyRow>;
    case 'family_child':
      return model.links as Map<string, AnyRow>;
    case 'event':
      return model.events as Map<string, AnyRow>;
    case 'appellation':
      return model.appellations as Map<string, AnyRow>;
    case 'person_title':
      return model.person_titles as Map<string, AnyRow>;
    case 'clan':
      return model.clans as Map<string, AnyRow>;
    case 'person_clan':
      return model.person_clans as Map<string, AnyRow>;
  }
}

function defaultsFor(op: SyncOp, now: string, ctx: ApplyContext): AnyRow {
  const meta = { rev: ctx.rev, updated_by: ctx.userId, updated_at: now, deleted_at: null };
  switch (op.entity) {
    case 'tree':
      throw new Error('op tree tidak disimpan sebagai baris');
    case 'person':
      return {
        id: op.id!,
        name: null,
        given: null,
        surname: null,
        prefix: null,
        suffix: null,
        nickname: null,
        sex: 'U',
        is_living: null,
        notes: null,
        linked_user_id: null,
        ...meta,
      } satisfies PersonRow;
    case 'family':
      return {
        id: op.id!,
        partner1_id: null,
        partner2_id: null,
        relation_status: null,
        marriage_kind: null,
        ...meta,
      } satisfies FamilyRow;
    case 'family_child':
      return {
        family_id: op.family_id!,
        person_id: op.person_id!,
        pedigree: 'birth',
        sort_order: 0,
        ...meta,
      } satisfies LinkRow;
    case 'event':
      return {
        id: op.id!,
        person_id: null,
        family_id: null,
        type: '',
        title: null,
        date_text: null,
        date_kind: null,
        date_from: null,
        date_to: null,
        place: null,
        ...meta,
      } satisfies EventRow;
    case 'appellation':
      return {
        id: op.id!,
        // person_id ditimpa oleh fields upsert; defaults saja cukup.
        person_id: '',
        value: '',
        sort_order: 0,
        ...meta,
      } satisfies AppellationRow;
    case 'person_title':
      return {
        id: op.id!,
        person_id: '',
        title: '',
        granted_by: null,
        note: null,
        sort_order: 0,
        date_text: null,
        date_kind: null,
        date_from: null,
        date_to: null,
        ...meta,
      } satisfies PersonTitleRow;
    case 'clan':
      return {
        id: op.id!,
        name: '',
        ...meta,
      } satisfies ClanRow;
    case 'person_clan':
      return {
        id: op.id!,
        person_id: '',
        clan_id: '',
        acquired_kind: 'birth',
        sort_order: 0,
        ...meta,
      } satisfies PersonClanRow;
  }
}

/** Baris hidup yang dirujuk harus ada. Dirujuk tapi sudah dihapus = ENTITY_DELETED. */
function refCode(model: SyncModel, row: AnyRow, entity: OpEntity): OpRejectCode | null {
  const check = (map: Map<string, { deleted_at: string | null }>, id: string | null) => {
    if (!id) return null;
    const target = map.get(id);
    if (!target) return 'REFERENCE_NOT_FOUND';
    if (target.deleted_at) return 'ENTITY_DELETED';
    return null;
  };
  if (entity === 'family') {
    const r = row as FamilyRow;
    return check(model.persons, r.partner1_id) ?? check(model.persons, r.partner2_id);
  }
  if (entity === 'family_child') {
    const r = row as LinkRow;
    return check(model.families, r.family_id) ?? check(model.persons, r.person_id);
  }
  if (entity === 'event') {
    const r = row as EventRow;
    return check(model.persons, r.person_id) ?? check(model.families, r.family_id);
  }
  if (entity === 'appellation') {
    const r = row as AppellationRow;
    return check(model.persons, r.person_id);
  }
  if (entity === 'person_title') {
    const r = row as PersonTitleRow;
    return check(model.persons, r.person_id);
  }
  if (entity === 'person_clan') {
    const r = row as PersonClanRow;
    return check(model.persons, r.person_id) ?? check(model.clans, r.clan_id);
  }
  return null;
}

/** Graf dari baris hidup saja. Orang yang dihapus dianggap tidak jadi pasangan/anak. */
export function graphOf(model: SyncModel): GraphState {
  const livePerson = (id: string | null) =>
    id && model.persons.get(id) && !model.persons.get(id)!.deleted_at ? id : null;

  const families = new Map<string, GraphFamily>();
  for (const f of model.families.values()) {
    if (f.deleted_at) continue;
    families.set(f.id, {
      id: f.id,
      partner1Id: livePerson(f.partner1_id),
      partner2Id: livePerson(f.partner2_id),
    });
  }
  const childLinks: GraphState['childLinks'] = [];
  for (const l of model.links.values()) {
    if (l.deleted_at || !families.has(l.family_id) || !livePerson(l.person_id)) continue;
    childLinks.push({ familyId: l.family_id, personId: l.person_id });
  }
  return { families, childLinks };
}

/** Judul silsilah: satu nilai per model. Id op harus id silsilah ini. */
function applyTreeOp(model: SyncModel, op: SyncOp): { code: OpRejectCode | null; changed: boolean } {
  if (op.id !== model.treeId) return { code: 'ENTITY_NOT_FOUND', changed: false };
  const fields = op.fields ?? {};
  if (!('title' in fields)) return { code: 'FIELD_REQUIRED', changed: false };
  if (!fieldsValid(fields)) return { code: 'INVALID_FIELD', changed: false };
  const title = (fields.title as string).trim();
  if (title === model.title) return { code: null, changed: false };
  model.title = title;
  return { code: null, changed: true };
}

/** Terapkan satu op. Mengubah model hanya kalau hasilnya OK. */
export function applyOp(model: SyncModel, op: SyncOp, ctx: ApplyContext): { code: OpRejectCode | null; changed: boolean } {
  if (op.entity === 'tree') return applyTreeOp(model, op);
  const key = keyOf(op);
  const map = mapOf(model, op.entity);
  const prev = map.get(key);

  if (op.action === 'delete') {
    if (!prev) return { code: 'ENTITY_NOT_FOUND', changed: false };
    if (prev.deleted_at) return { code: null, changed: false };
    map.set(key, { ...prev, deleted_at: ctx.now, rev: ctx.rev, updated_by: ctx.userId, updated_at: ctx.now });
    return { code: null, changed: true };
  }

  // Upsert
  const isLinkRevive = op.entity === 'family_child' && !!prev?.deleted_at;
  if (prev?.deleted_at && !isLinkRevive) return { code: 'ENTITY_DELETED', changed: false };

  const fields = op.fields ?? {};
  if (!fieldsValid(fields)) return { code: 'INVALID_FIELD', changed: false };

  const base = prev ?? defaultsFor(op, ctx.now, ctx);
  const next = { ...base, ...fields, rev: ctx.rev, updated_by: ctx.userId, updated_at: ctx.now, deleted_at: null } as AnyRow;

  if (op.entity === 'event' && !(next as EventRow).type) {
    return { code: 'FIELD_REQUIRED', changed: false };
  }
  if (op.entity === 'appellation') {
    const r = next as AppellationRow;
    if (!r.person_id || !r.value.trim()) {
      return { code: 'FIELD_REQUIRED', changed: false };
    }
  }
  if (op.entity === 'person_title') {
    const r = next as PersonTitleRow;
    // `title` COLUMN_RULE juga dipakai event (nullable); gelar wajib string non-kosong.
    if (!r.person_id || typeof r.title !== 'string' || !r.title.trim()) {
      return { code: 'FIELD_REQUIRED', changed: false };
    }
  }
  if (op.entity === 'clan') {
    const r = next as ClanRow;
    if (typeof r.name !== 'string' || !r.name.trim()) {
      return { code: 'FIELD_REQUIRED', changed: false };
    }
  }
  if (op.entity === 'person_clan') {
    const r = next as PersonClanRow;
    const kinds = new Set(['birth', 'marriage', 'adoption']);
    if (!r.person_id || !r.clan_id || !kinds.has(r.acquired_kind)) {
      return { code: 'FIELD_REQUIRED', changed: false };
    }
  }
  const ref = refCode(model, next, op.entity);
  if (ref) return { code: ref, changed: false };

  map.set(key, next);

  if (op.entity === 'family' || op.entity === 'family_child') {
    const change =
      op.entity === 'family'
        ? { kind: 'family' as const, familyId: key }
        : { kind: 'family_child' as const, familyId: (next as LinkRow).family_id, personId: (next as LinkRow).person_id };
    const violation = findViolation(graphOf(model), change);
    if (violation) {
      if (prev) map.set(key, prev);
      else map.delete(key);
      return { code: violation, changed: false };
    }
  }
  return { code: null, changed: true };
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function snapshotBefore(model: SyncModel, op: SyncOp): unknown | null {
  if (op.entity === 'tree') return { title: model.title };
  const prev = mapOf(model, op.entity).get(keyOf(op));
  return prev ? cloneJson(prev) : null;
}

function snapshotAfter(model: SyncModel, op: SyncOp): unknown | null {
  if (op.action === 'delete') return null;
  if (op.entity === 'tree') return { title: model.title };
  const row = mapOf(model, op.entity).get(keyOf(op));
  return row ? cloneJson(row) : null;
}

function historyOpKind(op: SyncOp, hadBefore: boolean): HistoryEntry['op'] {
  if (op.action === 'delete') return 'delete';
  return hadBefore ? 'update' : 'create';
}

/** Terapkan semua op berurutan. `alreadyApplied` = op_id yang sudah pernah diterima server. */
export function applyOps(
  model: SyncModel,
  ops: SyncOp[],
  ctx: ApplyContext,
  alreadyApplied: Set<string>,
): ApplyResult {
  const seen = new Set(alreadyApplied);
  const results: OpResult[] = [];
  const history: HistoryEntry[] = [];
  const conflicted: ConflictEntry[] = [];
  /** Rev baris saat entitas pertama kali disentuh dalam batch push ini. */
  const batchEntryRev = new Map<string, number>();
  const changed: ApplyResult['changed'] = {
    tree: false,
    persons: [],
    families: [],
    links: [],
    events: [],
    appellations: [],
    person_titles: [],
    clans: [],
    person_clans: [],
  };

  for (const op of ops) {
    if (seen.has(op.op_id)) {
      results.push({ op_id: op.op_id, code: null, changed: false, duplicate: true });
      continue;
    }
    seen.add(op.op_id);
    const before = snapshotBefore(model, op);
    // Konflik: klien mengedit dari rev lama (sebelum batch ini). Apply tetap
    // (LWW); laporkan saja. Rev yang naik dari op lain dalam batch yang sama
    // tidak dianggap konflik (satu user, beberapa edit berurutan).
    if (
      op.action === 'upsert' &&
      op.entity !== 'tree' &&
      before &&
      typeof before === 'object' &&
      before !== null &&
      'rev' in before &&
      typeof (before as { rev: unknown }).rev === 'number'
    ) {
      const entityKey = keyOf(op);
      if (!batchEntryRev.has(entityKey)) {
        batchEntryRev.set(entityKey, (before as { rev: number }).rev);
      }
      const baselineRev = batchEntryRev.get(entityKey)!;
      if (op.base_rev < baselineRev) {
        conflicted.push({
          entity: op.entity,
          id: entityKey,
          mine: { ...(op.fields ?? {}) },
          theirs: before,
        });
      }
    }
    const { code, changed: didChange } = applyOp(model, op, ctx);
    results.push({ op_id: op.op_id, code, changed: didChange, duplicate: false });
    if (code || !didChange) continue;
    history.push({
      entity: op.entity,
      entityId: op.entity === 'tree' ? model.treeId : keyOf(op),
      op: historyOpKind(op, before !== null),
      before,
      after: snapshotAfter(model, op),
    });
    if (op.entity === 'tree') {
      changed.tree = true;
      continue;
    }
    const key = keyOf(op);
    if (op.entity === 'person') changed.persons.push(key);
    else if (op.entity === 'family') changed.families.push(key);
    else if (op.entity === 'family_child') changed.links.push(key);
    else if (op.entity === 'event') changed.events.push(key);
    else if (op.entity === 'appellation') changed.appellations.push(key);
    else if (op.entity === 'person_title') changed.person_titles.push(key);
    else if (op.entity === 'clan') changed.clans.push(key);
    else if (op.entity === 'person_clan') changed.person_clans.push(key);
  }
  return { results, changed, history, conflicted };
}
