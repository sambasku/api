/**
 * Kampanye notifikasi dari CLI (Dagu `api/ops/dagu/notification-campaigns.yaml`, tiap menit).
 *
 * Memanggil `runDueNotificationCampaigns`: reset kuota WA bulanan (lazy,
 * jaring pengaman) lalu `processDueCampaigns.execute(5)` - jalankan kampanye
 * `scheduled` yang due + lanjutkan chunk `sending`.
 *
 * PENTING: pengiriman kampanye TIDAK atomic (tanpa claim). Cron Worker sudah
 * dihapus; Dagu dijaga `max_active_runs: 1`, jangan jalankan dua runner.
 *
 * Pakai:
 *   pnpm run:notification-campaigns
 *
 * DATABASE_URL (+ kredensial FCM) harus menunjuk env target.
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal + handler alarm).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import SETELAH dotenv load (cron-jobs -> container -> env.ts validasi env).
const { closeDb } = await import('../shared/database/drizzle/client');
const { runDueNotificationCampaigns } = await import('../composition/cron-jobs');

export async function runNotificationCampaigns() {
  const startedAt = Date.now();
  const result = await runDueNotificationCampaigns();
  logger.info(
    { processed: result.processed, durationMs: Date.now() - startedAt },
    'notification campaign selesai',
  );
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  runNotificationCampaigns()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Kampanye notifikasi gagal - tick berikutnya melanjutkan (status di DB)');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
