/**
 * Kontrak ast_json map version 1.
 * Acuan: docs/STATISTIC_AST_BOOK.md
 */

import { cellAsBoolean, cellAsString } from './ast-filter-utils';
import type { AstSourceUrlMapEntry } from './source-url-map';
import { parseSourceUrlMapField } from './source-url-map';

export type StatisticChartType = 'line' | 'bar_vertical' | 'bar_horizontal' | 'pie';

export type AstNormalizeOp = 'nfc' | 'trim' | 'collapseSpace';

export type AstFieldType = 'year' | 'int' | 'string';

/** Hanya `encoding.table_columns`: string URL HTTPS (gambar atau tautan). */
export type AstTableColumnType = AstFieldType | 'image' | 'url';

export interface AstEncodingSlot {
  field: string;
  type: AstFieldType;
  label: string;
  unit?: string;
  /** Hanya slot Y: sel kosong dibaca 0 (default: baris kosong dibuang). */
  emptyAs?: 'zero';
}

export interface AstAlias {
  from: string;
  localId: string;
}

export type AstJoinEntity = 'kecamatan' | 'kabupaten';

export interface AstJoin {
  local: { entity: AstJoinEntity; field: string };
  source: { field: string };
  normalize: AstNormalizeOp[];
  aliases: AstAlias[];
}

export interface AstRowFilter {
  field: string;
  eq: string;
}

export type AstFilterFieldType = AstFieldType | 'boolean';

export type AstFilterUi = 'enum' | 'search' | 'boolean';

export interface AstFilterSpec {
  field: string;
  type: AstFilterFieldType;
  label: string;
  ui: AstFilterUi;
  default?: string;
}

export interface AstDocumentV1 {
  reshape: { op: 'identity' };
  join: AstJoin;
  source_url_map?: AstSourceUrlMapEntry[];
  filter?: AstRowFilter;
  filters?: AstFilterSpec[];
  encoding: {
    x?: AstEncodingSlot;
    y: AstEncodingSlot;
    series?: AstEncodingSlot;
    slice?: AstEncodingSlot;
    table_columns?: AstTableColumnSlot[];
  };
}

export interface AstTableColumnSlot {
  field: string;
  type: AstTableColumnType;
  label: string;
}

export type AstProbeReason =
  | 'OK'
  | 'AST_INVALID'
  | 'RESHAPE_UNSUPPORTED'
  | 'JOIN_INVALID'
  | 'ENCODING_INVALID'
  | 'ROWS_MISSING_FIELD'
  | 'INT_PARSE_FAILED'
  | 'YEAR_PARSE_FAILED'
  | 'IMAGE_URL_INVALID'
  | 'TOO_MANY_ROWS';

const ALLOWED_NORMALIZE = new Set<AstNormalizeOp>(['nfc', 'trim', 'collapseSpace']);
const ALLOWED_FIELD_TYPES = new Set<AstFieldType>(['year', 'int', 'string']);
const TABLE_COLUMN_TYPES = new Set<AstTableColumnType>([
  'year',
  'int',
  'string',
  'image',
  'url',
]);
const MAX_ROWS = 5000;

export function isHttpsUrl(s: string): boolean {
  try {
    return new URL(s).protocol === 'https:';
  } catch {
    return false;
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

function parseEncodingSlot(raw: unknown, requireUnit = false): AstEncodingSlot | null {
  if (!isPlainObject(raw)) return null;
  if (!isString(raw.field) || raw.field.length === 0) return null;
  if (!isString(raw.type) || !ALLOWED_FIELD_TYPES.has(raw.type as AstFieldType)) return null;
  if (!isString(raw.label) || raw.label.length === 0) return null;
  const slot: AstEncodingSlot = {
    field: raw.field,
    type: raw.type as AstFieldType,
    label: raw.label,
  };
  if (isString(raw.unit) && raw.unit.length > 0) {
    slot.unit = raw.unit;
  } else if (requireUnit) {
    return null;
  }
  return slot;
}

export function parseTableColumnSlot(raw: unknown): AstTableColumnSlot | null {
  if (!isPlainObject(raw)) return null;
  if (!isString(raw.field) || raw.field.length === 0) return null;
  if (!isString(raw.type) || !TABLE_COLUMN_TYPES.has(raw.type as AstTableColumnType)) {
    return null;
  }
  if (!isString(raw.label) || raw.label.length === 0) return null;
  return {
    field: raw.field,
    type: raw.type as AstTableColumnType,
    label: raw.label,
  };
}

const ALLOWED_FILTER_UI = new Set<AstFilterUi>(['enum', 'search', 'boolean']);
const ALLOWED_FILTER_FIELD_TYPES = new Set<AstFilterFieldType>([
  'year',
  'int',
  'string',
  'boolean',
]);

function parseFilterSpec(raw: unknown): AstFilterSpec | null {
  if (!isPlainObject(raw)) return null;
  if (!isString(raw.field) || raw.field.length === 0) return null;
  if (!isString(raw.type) || !ALLOWED_FILTER_FIELD_TYPES.has(raw.type as AstFilterFieldType)) {
    return null;
  }
  if (!isString(raw.label) || raw.label.length === 0) return null;
  if (!isString(raw.ui) || !ALLOWED_FILTER_UI.has(raw.ui as AstFilterUi)) return null;
  const type = raw.type as AstFilterFieldType;
  const ui = raw.ui as AstFilterUi;
  if (type === 'boolean' && ui !== 'boolean') return null;
  if (ui === 'boolean' && type !== 'boolean') return null;
  if (ui === 'search' && type !== 'string') return null;
  if (ui === 'enum' && type === 'boolean') return null;
  const spec: AstFilterSpec = {
    field: raw.field,
    type,
    label: raw.label,
    ui,
  };
  if (isString(raw.default) && raw.default.length > 0) {
    const d = raw.default.trim().toLowerCase();
    if (type === 'boolean' && d !== 'true' && d !== 'false') return null;
    spec.default = type === 'boolean' ? d : raw.default;
  }
  return spec;
}

/** Parse + validasi bentuk dokumen. Tidak cek isi rows. */
export function parseAstDocumentV1(rawJson: string): AstDocumentV1 | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;

  const reshape = parsed.reshape;
  if (!isPlainObject(reshape) || reshape.op !== 'identity') return null;

  const joinRaw = parsed.join;
  if (!isPlainObject(joinRaw)) return null;
  const local = joinRaw.local;
  const source = joinRaw.source;
  if (!isPlainObject(local) || !isPlainObject(source)) return null;
  if (local.entity !== 'kecamatan' && local.entity !== 'kabupaten') return null;
  if (!isString(local.field) || local.field.length === 0) return null;
  if (!isString(source.field) || source.field.length === 0) return null;
  if (!Array.isArray(joinRaw.normalize)) return null;
  const normalize: AstNormalizeOp[] = [];
  for (const op of joinRaw.normalize) {
    if (!isString(op) || !ALLOWED_NORMALIZE.has(op as AstNormalizeOp)) return null;
    normalize.push(op as AstNormalizeOp);
  }
  if (!Array.isArray(joinRaw.aliases)) return null;
  const aliases: AstAlias[] = [];
  for (const a of joinRaw.aliases) {
    if (!isPlainObject(a)) return null;
    if (!isString(a.from) || a.from.length === 0) return null;
    if (!isString(a.localId) || a.localId.length === 0) return null;
    aliases.push({ from: a.from, localId: a.localId });
  }

  const encodingRaw = parsed.encoding;
  if (!isPlainObject(encodingRaw)) return null;
  const y = parseEncodingSlot(encodingRaw.y);
  if (!y) return null;
  const emptyAs = (encodingRaw.y as Record<string, unknown>).emptyAs;
  if (emptyAs !== undefined) {
    if (emptyAs !== 'zero') return null;
    y.emptyAs = 'zero';
  }

  const encoding: AstDocumentV1['encoding'] = { y };
  if (encodingRaw.x !== undefined) {
    const x = parseEncodingSlot(encodingRaw.x);
    if (!x) return null;
    encoding.x = x;
  }
  if (encodingRaw.series !== undefined) {
    const series = parseEncodingSlot(encodingRaw.series);
    if (!series) return null;
    encoding.series = series;
  }
  if (encodingRaw.slice !== undefined) {
    const slice = parseEncodingSlot(encodingRaw.slice);
    if (!slice) return null;
    encoding.slice = slice;
  }
  if (encodingRaw.table_columns !== undefined) {
    if (!Array.isArray(encodingRaw.table_columns)) return null;
    const table_columns: AstTableColumnSlot[] = [];
    for (const col of encodingRaw.table_columns) {
      const slot = parseTableColumnSlot(col);
      if (!slot) return null;
      table_columns.push(slot);
    }
    if (table_columns.length === 0) return null;
    encoding.table_columns = table_columns;
  }

  const filterSection = parseAstFilterSection(parsed);
  if (filterSection === null) return null;
  const { filter, filters } = filterSection;

  const sourceUrlMapParsed = parseSourceUrlMapField(parsed.source_url_map);
  if (sourceUrlMapParsed === null) return null;

  const doc: AstDocumentV1 = {
    reshape: { op: 'identity' },
    join: {
      local: { entity: local.entity as AstJoinEntity, field: local.field },
      source: { field: source.field },
      normalize,
      aliases,
    },
    filter,
    filters,
    encoding,
  };
  if (sourceUrlMapParsed !== undefined) {
    doc.source_url_map = sourceUrlMapParsed;
  }
  return doc;
}

export function applyRowFilterEq(
  rows: Record<string, unknown>[],
  field: string,
  eq: string,
): Record<string, unknown>[] {
  return rows.filter((row) => {
    const raw = cellAsString(row, field);
    return raw !== null && raw.trim() === eq;
  });
}

function probeSlotValue(
  slot: AstEncodingSlot | AstTableColumnSlot,
  row: Record<string, unknown>,
): AstProbeReason {
  const raw = cellAsString(row, slot.field);
  if (raw === null) return 'ROWS_MISSING_FIELD';
  if (slot.type === 'int') {
    if (!/^\d+$/.test(raw)) return 'INT_PARSE_FAILED';
    return 'OK';
  }
  if (slot.type === 'year') {
    if (!/^\d{4}$/.test(raw)) return 'YEAR_PARSE_FAILED';
    const n = Number(raw);
    if (n < 1900 || n > 2100) return 'YEAR_PARSE_FAILED';
    return 'OK';
  }
  if (slot.type === 'image' || slot.type === 'url') {
    if (!isHttpsUrl(raw)) return 'IMAGE_URL_INVALID';
    return 'OK';
  }
  return 'OK';
}

/** `filter` + `filters[]` dari root dokumen AST (dipakai v1 dan v2). */
export function parseAstFilterSection(
  parsed: Record<string, unknown>,
): { filter?: AstRowFilter; filters?: AstFilterSpec[] } | null {
  let filter: AstRowFilter | undefined;
  const filterRaw = parsed.filter;
  if (filterRaw !== undefined) {
    if (!isPlainObject(filterRaw)) return null;
    if (!isString(filterRaw.field) || filterRaw.field.length === 0) return null;
    if (!isString(filterRaw.eq) || filterRaw.eq.length === 0) return null;
    filter = { field: filterRaw.field, eq: filterRaw.eq };
  }

  let filters: AstFilterSpec[] | undefined;
  const filtersRaw = parsed.filters;
  if (filtersRaw !== undefined) {
    if (!Array.isArray(filtersRaw) || filtersRaw.length === 0) return null;
    const seen = new Set<string>();
    filters = [];
    for (const item of filtersRaw) {
      const spec = parseFilterSpec(item);
      if (!spec || seen.has(spec.field)) return null;
      seen.add(spec.field);
      filters.push(spec);
    }
  }

  return { filter, filters };
}

/** Probe dokumen + rows datar. */
export function applyAstRowFilter(
  ast: AstDocumentV1,
  rows: Record<string, unknown>[],
): Record<string, unknown>[] {
  if (!ast.filter) return rows;
  const { field, eq } = ast.filter;
  return applyRowFilterEq(rows, field, eq);
}

export function applyActiveConsumerFilters(
  ast: AstDocumentV1,
  rows: Record<string, unknown>[],
  active: Record<string, string>,
): Record<string, unknown>[] {
  const specByField = new Map(
    (ast.filters ?? []).map((spec) => [spec.field, spec]),
  );
  let out = rows;
  for (const [field, value] of Object.entries(active)) {
    const spec = specByField.get(field);
    if (spec?.ui === 'boolean') {
      if (value !== 'true') continue;
      out = out.filter((row) => cellAsBoolean(row, field) === true);
      continue;
    }
    if (spec?.ui === 'search') {
      const needle = value.trim().toLowerCase();
      if (needle.length === 0) continue;
      out = out.filter((row) => {
        const raw = cellAsString(row, field);
        return raw !== null && raw.toLowerCase().includes(needle);
      });
      continue;
    }
    out = applyRowFilterEq(out, field, value);
  }
  return out;
}

/** Nomor baris 1..n untuk kolom `no` di tabel (runtime, bukan dari Open Data). */
export function injectTableRowNumbers(
  ast: AstDocumentV1,
  rows: Record<string, unknown>[],
): Record<string, unknown>[] {
  const cols = ast.encoding.table_columns;
  if (!cols?.some((c) => c.field === 'no')) return rows;
  return rows.map((row, index) => ({
    ...row,
    no: String(index + 1),
  }));
}

export function probeAstAgainstRows(
  ast: AstDocumentV1,
  rows: Record<string, unknown>[],
  chartType: StatisticChartType,
  outputKind: 'chart' | 'table' | 'image' | 'url' | 'text' | 'markdown' = 'chart',
): AstProbeReason {
  if (rows.length > MAX_ROWS) return 'TOO_MANY_ROWS';
  if (ast.reshape.op !== 'identity') return 'RESHAPE_UNSUPPORTED';
  if (ast.join.local.entity !== 'kecamatan' && ast.join.local.entity !== 'kabupaten') {
    return 'JOIN_INVALID';
  }

  const listTable = outputKind === 'table' && ast.encoding.table_columns != null;

  if (listTable) {
    const slots = ast.encoding.table_columns!;
    const skipSource =
      ast.join.source.field === '_' || ast.join.local.entity === 'kabupaten';
    for (const row of rows) {
      if (!isPlainObject(row)) return 'ROWS_MISSING_FIELD';
      if (!skipSource && cellAsString(row, ast.join.source.field) === null) {
        return 'ROWS_MISSING_FIELD';
      }
      for (const slot of slots) {
        if (slot.field === 'no') continue;
        const reason = probeSlotValue(slot, row);
        if (reason !== 'OK') return reason;
      }
    }
    return 'OK';
  }

  if (chartType === 'pie') {
    if (!ast.encoding.slice) return 'ENCODING_INVALID';
  } else {
    if (!ast.encoding.x) return 'ENCODING_INVALID';
  }

  const slots: AstEncodingSlot[] = [ast.encoding.y];
  if (ast.encoding.x) slots.push(ast.encoding.x);
  if (ast.encoding.series) slots.push(ast.encoding.series);
  if (ast.encoding.slice) slots.push(ast.encoding.slice);

  const skipSource =
    ast.join.source.field === '_' || ast.join.local.entity === 'kabupaten';

  for (const row of rows) {
    if (!isPlainObject(row)) return 'ROWS_MISSING_FIELD';
    if (!skipSource && cellAsString(row, ast.join.source.field) === null) {
      return 'ROWS_MISSING_FIELD';
    }
    for (const slot of slots) {
      const reason = probeSlotValue(slot, row);
      if (reason !== 'OK') return reason;
    }
  }
  return 'OK';
}

export function normalizeJoinValue(raw: string, ops: AstNormalizeOp[]): string {
  let out = raw;
  for (const op of ops) {
    if (op === 'nfc') out = out.normalize('NFC');
    else if (op === 'trim') out = out.trim();
    else if (op === 'collapseSpace') out = out.replace(/\s+/g, ' ');
  }
  return out;
}
