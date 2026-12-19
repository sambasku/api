/**
 * Kontrak ast_json map version 2 (data inline + geo entity luas).
 * Acuan: docs/STATISTIC_AST_BOOK.md + plan Data Statistik hub.
 */

import type {
  AstDocumentV1,
  AstEncodingSlot,
  AstProbeReason,
  AstTableColumnSlot,
  StatisticChartType,
} from './ast';
import {
  isHttpsUrl,
  parseAstFilterSection,
  parseTableColumnSlot,
  probeAstAgainstRows,
} from './ast';
import type { AstSourceUrlMapEntry } from './source-url-map';
import { parseSourceUrlMapField } from './source-url-map';

export type StatisticGeoEntity = 'kabupaten' | 'kecamatan' | 'desa';

export type StatisticOutputKind =
  | 'chart'
  | 'table'
  | 'image'
  | 'url'
  | 'text'
  | 'markdown';

export type AstPayloadV2 =
  | { text: string }
  | { href: string }
  | { image_url: string }
  | { markdown: string };

export interface AstDocumentV2 {
  reshape: { op: 'identity' };
  source_url_map?: AstSourceUrlMapEntry[];
  filter?: import('./ast').AstRowFilter;
  filters?: import('./ast').AstFilterSpec[];
  join: {
    local: { entity: StatisticGeoEntity; field: string };
    source: { field: string };
    normalize: import('./ast').AstNormalizeOp[];
    aliases: import('./ast').AstAlias[];
  };
  encoding: AstDocumentV1['encoding'];
  payload?: AstPayloadV2;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

function parsePayload(raw: unknown): AstPayloadV2 | null {
  if (!isPlainObject(raw)) return null;
  if (isString(raw.markdown) && raw.markdown.trim().length > 0) {
    return { markdown: raw.markdown };
  }
  if (isString(raw.text) && raw.text.length > 0) return { text: raw.text };
  if (isString(raw.href) && isHttpsUrl(raw.href)) return { href: raw.href };
  if (isString(raw.image_url) && isHttpsUrl(raw.image_url)) return { image_url: raw.image_url };
  return null;
}

export function staticPayloadMatchesOutputKind(
  outputKind: StatisticOutputKind,
  payload: AstPayloadV2,
): boolean {
  switch (outputKind) {
    case 'text':
      return 'text' in payload;
    case 'url':
      return 'href' in payload;
    case 'image':
      return 'image_url' in payload;
    case 'markdown':
      return 'markdown' in payload;
    default:
      return false;
  }
}

const GEO_ENTITIES = new Set<StatisticGeoEntity>(['kabupaten', 'kecamatan', 'desa']);

function parseEncodingSlot(raw: unknown): import('./ast').AstEncodingSlot | null {
  if (!isPlainObject(raw)) return null;
  if (!isString(raw.field) || raw.field.length === 0) return null;
  if (!isString(raw.type) || !['year', 'int', 'string'].includes(raw.type)) return null;
  if (!isString(raw.label) || raw.label.length === 0) return null;
  const slot: import('./ast').AstEncodingSlot = {
    field: raw.field,
    type: raw.type as import('./ast').AstFieldType,
    label: raw.label,
  };
  if (isString(raw.unit) && raw.unit.length > 0) slot.unit = raw.unit;
  const emptyAs = raw.emptyAs;
  if (emptyAs !== undefined) {
    if (emptyAs !== 'zero') return null;
    slot.emptyAs = 'zero';
  }
  return slot;
}

/** Parse v2: entity desa/kabupaten/kecamatan + payload opsional. */
export function parseAstDocumentV2(rawJson: string): AstDocumentV2 | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;

  const payload = parsed.payload !== undefined ? parsePayload(parsed.payload) : undefined;
  if (parsed.payload !== undefined && !payload) return null;

  const reshape = parsed.reshape;
  if (!isPlainObject(reshape) || reshape.op !== 'identity') return null;

  const joinRaw = parsed.join;
  if (!isPlainObject(joinRaw)) return null;
  const local = joinRaw.local;
  const source = joinRaw.source;
  if (!isPlainObject(local) || !isPlainObject(source)) return null;
  if (!isString(local.entity) || !GEO_ENTITIES.has(local.entity as StatisticGeoEntity)) return null;
  if (!isString(local.field) || local.field.length === 0) return null;
  if (!isString(source.field) || source.field.length === 0) return null;
  if (!Array.isArray(joinRaw.normalize)) return null;
  const normalize: import('./ast').AstNormalizeOp[] = [];
  const allowedNorm = new Set(['nfc', 'trim', 'collapseSpace']);
  for (const op of joinRaw.normalize) {
    if (!isString(op) || !allowedNorm.has(op)) return null;
    normalize.push(op as import('./ast').AstNormalizeOp);
  }
  if (!Array.isArray(joinRaw.aliases)) return null;
  const aliases: import('./ast').AstAlias[] = [];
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

  const encoding: AstDocumentV2['encoding'] = { y };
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
    const table_columns = [];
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

  const doc: AstDocumentV2 = {
    reshape: { op: 'identity' },
    join: {
      local: { entity: local.entity as StatisticGeoEntity, field: local.field },
      source: { field: source.field },
      normalize,
      aliases,
    },
    encoding,
  };
  if (filter) doc.filter = filter;
  if (filters) doc.filters = filters;
  if (payload) doc.payload = payload;
  if (sourceUrlMapParsed !== undefined) doc.source_url_map = sourceUrlMapParsed;
  return doc;
}

/** Master dengan `table_columns` wajib diperlakukan sebagai tabel di read-path (selaras v1 Open Data). */
export function effectiveInlineOutputKind(
  ast: AstDocumentV2,
  stored: StatisticOutputKind,
): StatisticOutputKind {
  const hasTable =
    ast.encoding.table_columns != null && ast.encoding.table_columns.length > 0;
  if (stored === 'table' || hasTable) return 'table';
  if (ast.payload) {
    if ('markdown' in ast.payload) return 'markdown';
    if ('text' in ast.payload) return 'text';
    if ('href' in ast.payload) return 'url';
    if ('image_url' in ast.payload) return 'image';
  }
  return stored;
}

/** Daftar katalog: samakan `output_kind` wire dengan read-path inline v2. */
export function effectiveCatalogOutputKind(
  stored: StatisticOutputKind,
  astJson: string,
): StatisticOutputKind {
  const ast = parseAstDocumentV2(astJson);
  if (!ast) return stored;
  return effectiveInlineOutputKind(ast, stored);
}

/** Baris + filter konsumen memakai kontrak v1 (join tidak dipakai saat slice baris). */
export function consumerRowAstFromV2(ast: AstDocumentV2): AstDocumentV1 {
  return {
    reshape: ast.reshape,
    join: ast.join as unknown as AstDocumentV1['join'],
    filter: ast.filter,
    filters: ast.filters,
    encoding: ast.encoding,
  };
}

export function extractInlineDataRows(rawJson: string): Record<string, unknown>[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  const data = parsed.data;
  if (!Array.isArray(data)) return null;
  const rows: Record<string, unknown>[] = [];
  for (const row of data) {
    if (!isPlainObject(row)) return null;
    rows.push(row);
  }
  return rows;
}

/** Wire publik: jangan kirim ulang array data besar di ast. */
export function sanitizeAstForWire(rawJson: string): Record<string, unknown> {
  const base = JSON.parse(rawJson) as Record<string, unknown>;
  const strip = (obj: Record<string, unknown>) => {
    const { data: _d, source_url_map: _m, ...rest } = obj;
    return rest;
  };
  if ('data' in base || 'source_url_map' in base) {
    return strip(base);
  }
  return base;
}

function probeSlotValue(
  slot: AstEncodingSlot | AstTableColumnSlot,
  row: Record<string, unknown>,
): AstProbeReason {
  const field = slot.field;
  if (!(field in row)) return 'ROWS_MISSING_FIELD';
  const v = row[field];
  const raw =
    typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : null;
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
  if ((slot.type as string) === 'image' || (slot.type as string) === 'url') {
    if (!isHttpsUrl(raw)) return 'IMAGE_URL_INVALID';
    return 'OK';
  }
  return 'OK';
}

function probeTabularV2(
  ast: AstDocumentV2,
  rows: Record<string, unknown>[],
  chartType: StatisticChartType,
  outputKind: StatisticOutputKind,
): AstProbeReason {
  if (ast.join.local.entity === 'kecamatan') {
    return probeAstAgainstRows(ast as AstDocumentV1, rows, chartType, outputKind);
  }

  const listTable = outputKind === 'table' && ast.encoding.table_columns != null;
  if (listTable) {
    const slots = ast.encoding.table_columns!;
    const skipSource =
      ast.join.source.field === '_' || ast.join.local.entity === 'kabupaten';
    for (const row of rows) {
      if (!isPlainObject(row)) return 'ROWS_MISSING_FIELD';
      if (!skipSource) {
        const sv = row[ast.join.source.field];
        if (typeof sv !== 'string' && typeof sv !== 'number') return 'ROWS_MISSING_FIELD';
      }
      for (const slot of slots) {
        if (slot.field === 'no') continue;
        const reason = probeSlotValue(slot, row);
        if (reason !== 'OK') return reason;
      }
    }
    return 'OK';
  }

  if (rows.length > 5000) return 'TOO_MANY_ROWS';
  if (ast.reshape.op !== 'identity') return 'RESHAPE_UNSUPPORTED';

  if (outputKind === 'chart' || outputKind === 'table') {
    if (chartType === 'pie') {
      if (!ast.encoding.slice) return 'ENCODING_INVALID';
    } else if (!ast.encoding.x && outputKind === 'chart') {
      return 'ENCODING_INVALID';
    }
  }

  const slots: AstEncodingSlot[] = [ast.encoding.y];
  if (ast.encoding.x) slots.push(ast.encoding.x);
  if (ast.encoding.series) slots.push(ast.encoding.series);
  if (ast.encoding.slice) slots.push(ast.encoding.slice);

  const sourceField = ast.join.source.field;
  const skipSource = sourceField === '_' || ast.join.local.entity === 'kabupaten';

  for (const row of rows) {
    if (!isPlainObject(row)) return 'ROWS_MISSING_FIELD';
    if (!skipSource) {
      const sv = row[sourceField];
      if (typeof sv !== 'string' && typeof sv !== 'number') return 'ROWS_MISSING_FIELD';
    }
    for (const slot of slots) {
      const reason = probeSlotValue(slot, row);
      if (reason !== 'OK') return reason;
    }
  }
  return 'OK';
}

export function probeAstV2(
  ast: AstDocumentV2,
  rows: Record<string, unknown>[],
  chartType: StatisticChartType,
  outputKind: StatisticOutputKind,
): AstProbeReason {
  if (
    outputKind === 'text' ||
    outputKind === 'url' ||
    outputKind === 'image' ||
    outputKind === 'markdown'
  ) {
    if (!ast.payload) return 'ENCODING_INVALID';
    return staticPayloadMatchesOutputKind(outputKind, ast.payload) ? 'OK' : 'ENCODING_INVALID';
  }
  if (rows.length === 0) return 'ROWS_MISSING_FIELD';
  return probeTabularV2(ast, rows, chartType, outputKind);
}

export function geoScopeMatchesEntity(
  geoScope: StatisticGeoEntity,
  entity: StatisticGeoEntity,
): boolean {
  return geoScope === entity;
}

/** `join.local.entity` dari ast_json mentah; null bila tidak ada / tidak valid. */
export function joinEntityFromAstJson(astJson: string): StatisticGeoEntity | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(astJson);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  const join = parsed.join;
  if (!isPlainObject(join)) return null;
  const local = join.local;
  if (!isPlainObject(local)) return null;
  const entity = local.entity;
  if (isString(entity) && GEO_ENTITIES.has(entity as StatisticGeoEntity)) {
    return entity as StatisticGeoEntity;
  }
  return null;
}

/**
 * Scope efektif untuk katalog publik: `join.local.entity` jika ada;
 * legacy (entity kosong / geo_scope kolom kosong atau salah) = kecamatan.
 */
export function effectiveCatalogGeoScope(
  _storedGeoScope: StatisticGeoEntity,
  astJson: string,
): StatisticGeoEntity {
  const entity = joinEntityFromAstJson(astJson);
  if (entity) return entity;
  return 'kecamatan';
}