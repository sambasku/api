/**
 * Id share Tujuman = ULID `activity_events`.
 * Feed beranda mengirim wire `tujuman:<ulid>` - strip satu prefix itu.
 * `daily` / `practice` / kosong = bukan id share (caller harus 404).
 */
export function normalizeTujumanShareId(raw: string | null | undefined): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return null;
  const stripped = s.startsWith('tujuman:') ? s.slice('tujuman:'.length) : s;
  if (!stripped || stripped === 'daily' || stripped === 'practice') return null;
  return stripped;
}
