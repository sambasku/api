import type { ActivityEventKind } from '@/modules/activity/domain/entities/activity-event.entity';

/**
 * Streak consecutive WIB + 1 hari grace.
 * Spek: docs/LEVELING_AND_STREAK_IMPLEMENT.md §8
 *
 * Aturan: aktivitas apa pun mengisi hari streak. Sumbernya gabungan
 * `activity_events` (semua kind kecuali daftar di bawah, termasuk yang sudah
 * di-hide) dan `user_activity_days` (aksi tulis tanpa event).
 */

/** Kind yang bukan aksi pengguna; selain ini semua kind mengisi hari streak. */
export const STREAK_EXCLUDED_KINDS = [
  'search_miss',
  'user_joined',
] as const satisfies readonly ActivityEventKind[];

/** Batas baca riwayat; streak lebih panjang dari ini mentok di angka ini. */
export const STREAK_WINDOW_DAYS = 400;

/** Offset WIB dari UTC dalam jam. */
export const WIB_OFFSET_HOURS = 7;

/**
 * Tanggal kalender WIB `YYYY-MM-DD` dari epoch ms UTC.
 */
export function wibDateKey(epochMs: number): string {
  const shifted = new Date(epochMs + WIB_OFFSET_HOURS * 3600_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Mundur 1 hari kalender dari key `YYYY-MM-DD` (tanpa zona - key sudah WIB). */
export function prevDateKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const noonUtc = Date.UTC(y!, m! - 1, d!, 12, 0, 0);
  const prev = new Date(noonUtc - 24 * 3600_000);
  const ys = prev.getUTCFullYear();
  const ms = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const ds = String(prev.getUTCDate()).padStart(2, '0');
  return `${ys}-${ms}-${ds}`;
}

/**
 * Hitung streak dari set hari aktif (key WIB).
 * - Hari dengan aktivitas: streak++
 * - Satu hari bolong: pakai grace, lanjut
 * - Dua hari bolong berurutan: stop
 * - Hari ini belum selesai: kosong hari ini tidak dihitung bolong
 */
export function computeStreakDays(
  activeDayKeys: ReadonlySet<string>,
  todayKey: string,
): number {
  if (activeDayKeys.size === 0) return 0;

  let streak = 0;
  let cursor = activeDayKeys.has(todayKey) ? todayKey : prevDateKey(todayKey);
  let graceUsed = false;
  // Batasi iterasi window + sedikit buffer
  for (let i = 0; i < STREAK_WINDOW_DAYS + 2; i++) {
    if (activeDayKeys.has(cursor)) {
      streak += 1;
      graceUsed = false;
      cursor = prevDateKey(cursor);
      continue;
    }
    if (!graceUsed) {
      graceUsed = true;
      cursor = prevDateKey(cursor);
      continue;
    }
    break;
  }
  return streak;
}
