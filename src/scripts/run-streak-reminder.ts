/**
 * Pengingat streak dari CLI (Dagu `api/ops/dagu/streak-reminder.yaml`, tiap 10 menit).
 *
 * Memanggil `RunStreakReminderUseCase` yang sama dengan cron Worker: kirim
 * pengingat (inbox + FCM) ke user opt-in yang belum dapat reminder di hari WIB
 * itu. Jam tenang (08:00-20:00 WIB) dan kill switch dicek di use case, jadi
 * tick di luar jam itu hanya return `quiet_hours`. Idempoten - dedupe per user
 * per hari WIB lewat tabel notifications.
 *
 * Pakai:
 *   pnpm run:streak-reminder
 *
 * DATABASE_URL (+ kredensial FCM) harus menunjuk env target.
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import SETELAH dotenv load (container -> env.ts validasi env). Container
// dipakai agar wiring (inbox + notifyUser) identik dengan Worker.
const { closeDb } = await import('../shared/database/drizzle/client');
const { runStreakReminderUseCase } = await import('../composition/container');

export async function runStreakReminder() {
  const startedAt = Date.now();
  const result = await runStreakReminderUseCase.execute();
  logger.info(
    {
      ran: result.ran,
      sent: result.sent,
      reason: result.reason ?? null,
      durationMs: Date.now() - startedAt,
    },
    'streak reminder selesai',
  );
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  runStreakReminder()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Streak reminder gagal - tick berikutnya mengejar (idempoten)');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
