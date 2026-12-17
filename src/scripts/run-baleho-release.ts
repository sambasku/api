/**
 * Release baleho dari CLI (Dagu `api/ops/dagu/baleho-release.yaml`, tiap 5 menit).
 *
 * Memanggil use case yang sama dengan cron Worker (`runDueBalehoRelease`):
 * `notifyEndingSoon()` (H-1, 1x) lalu `releaseDue()` (batal karena timeout
 * bayar 48 jam, expire baleho live yang lewat `ends_at`). Idempoten - tick
 * berulang aman, tick ganda (Worker + Dagu) aman.
 *
 * Pakai:
 *   pnpm run:baleho-release
 *
 * DATABASE_URL (+ kredensial FCM) harus menunjuk env target.
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import SETELAH dotenv load (container -> env.ts validasi env). Container
// dipakai agar wiring identik dengan Worker.
const { closeDb } = await import('../shared/database/drizzle/client');
const { balehoUseCases } = await import('../composition/container');

export async function runBalehoRelease() {
  const startedAt = Date.now();
  const ending = await balehoUseCases.notifyEndingSoon();
  const released = await balehoUseCases.releaseDue();
  const result = {
    cancelled: released.cancelled,
    expired: released.expired,
    endingSoonNotified: ending.notified,
  };
  logger.info({ ...result, durationMs: Date.now() - startedAt }, 'baleho release selesai');
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  runBalehoRelease()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Baleho release gagal - tick berikutnya mengejar (idempoten)');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
