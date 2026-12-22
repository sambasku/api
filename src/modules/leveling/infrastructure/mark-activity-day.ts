import type { AppDatabase } from '@/shared/database/drizzle/client';
import { userActivityDays } from '@/shared/database/drizzle/schema';
import { wibDateKey } from '../domain/streak';

/**
 * Catat hari aktif streak. Map per isolate menahan tulis ulang di hari yang
 * sama; lintas isolate ditahan primary key. Best-effort: gagal = dicatat di log,
 * aksi utama tidak ikut gagal dan aksi berikutnya mencoba lagi.
 */
export function createMarkActivityDay(
  db: AppDatabase,
): (userId: string, nowMs?: number) => Promise<void> {
  const lastDayByUser = new Map<string, string>();

  return async (userId, nowMs = Date.now()) => {
    const dayKey = wibDateKey(nowMs);
    if (lastDayByUser.get(userId) === dayKey) return;
    lastDayByUser.set(userId, dayKey);
    try {
      await db
        .insert(userActivityDays)
        .values({ userId, dayKey })
        .onConflictDoNothing();
    } catch (err) {
      lastDayByUser.delete(userId);
      console.error(
        '[streak] gagal mencatat hari aktif (diabaikan):',
        err instanceof Error ? err.message : err,
      );
    }
  };
}
