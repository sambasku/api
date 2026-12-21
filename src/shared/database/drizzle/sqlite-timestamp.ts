/**
 * Hydrate nilai kolom Drizzle `integer(..., { mode: 'timestamp' })` dari
 * hasil SQL mentah (union / mapWith) jadi `Date`. Tanpa ini LibSQL sering
 * mengembalikan unix detik (number) meski tipe TS bilang Date.
 */
export function coerceSqliteTimestamp(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** mapWith Drizzle: sama dengan coerce; fallback null tetap null. */
export function mapSqliteTimestamp(value: unknown): Date | null {
  return coerceSqliteTimestamp(value);
}