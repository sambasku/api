export function cellAsString(row: Record<string, unknown>, field: string): string | null {
  if (!(field in row)) return null;
  const v = row[field];
  if (typeof v === 'string') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return null;
}

const TRUE_LITERALS = new Set(['1', 'true', 'yes', 'ya', 'y']);
const FALSE_LITERALS = new Set(['0', 'false', 'no', 'tidak', 'n', '']);

/** Parse nilai sel upstream ke boolean (null = tidak bisa dibaca). */
export function cellAsBoolean(row: Record<string, unknown>, field: string): boolean | null {
  if (!(field in row)) return null;
  const v = row[field];
  if (typeof v === 'boolean') return v;
  const raw = cellAsString(row, field);
  if (raw === null) return null;
  const norm = raw.trim().toLowerCase();
  if (TRUE_LITERALS.has(norm)) return true;
  if (FALSE_LITERALS.has(norm)) return false;
  return null;
}

export function parseBooleanQueryToken(raw: string | undefined): 'true' | 'false' | null {
  if (raw === undefined) return null;
  const norm = raw.trim().toLowerCase();
  if (norm === '1' || norm === 'true' || norm === 'yes' || norm === 'ya') return 'true';
  if (norm === '0' || norm === 'false' || norm === 'no' || norm === 'tidak') return 'false';
  return null;
}