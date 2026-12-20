/** Map id segmen URL vendor → `regions.id` (arah keluar, bukan join.aliases). */
export interface AstSourceUrlMapEntry {
  localId: string;
  to: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

const ULID_LIKE = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
const MAX_MAP_ENTRIES = 512;
const MAX_TO_LEN = 500;

/** `undefined` = tidak ada; `null` = ada tapi invalid. */
export function parseSourceUrlMapField(
  raw: unknown,
): AstSourceUrlMapEntry[] | undefined | null {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return null;
  if (raw.length > MAX_MAP_ENTRIES) return null;
  const out: AstSourceUrlMapEntry[] = [];
  const seenLocal = new Set<string>();
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    if (!isString(item.localId) || !ULID_LIKE.test(item.localId)) return null;
    if (!isString(item.to) || item.to.length === 0 || item.to.length > MAX_TO_LEN) return null;
    if (seenLocal.has(item.localId)) return null;
    seenLocal.add(item.localId);
    out.push({ localId: item.localId, to: item.to.trim() });
  }
  return out;
}

export function parseSourceUrlMapFromAstJson(
  rawJson: string,
): AstSourceUrlMapEntry[] | undefined | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  return parseSourceUrlMapField(parsed.source_url_map);
}

export function resolveVendorIdFromSourceUrlMap(
  map: AstSourceUrlMapEntry[] | undefined,
  regionId: string | null,
): string | null {
  if (!map?.length || !regionId) return null;
  const hit = map.find((e) => e.localId === regionId);
  return hit?.to ?? null;
}

export function probeIdWilayahFromMap(
  map: AstSourceUrlMapEntry[] | undefined,
): string | null {
  return map?.[0]?.to ?? null;
}