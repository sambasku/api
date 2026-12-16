/**
 * Sinkron slot Top 10 HITS tab viewed (#372) dari CLI (Dagu
 * `api/ops/dagu/hot-viewed-slots.yaml`, tiap 5 menit).
 *
 * Memanggil `SyncHotViewedSlotsUseCase` yang sama dengan cron Worker, dengan
 * `force: true`: jadwal ditentukan Dagu, bukan due-check 5 menit. Tetap
 * menulis `hot_viewed_slots_last_sync_at`, jadi due-check Worker skip selama
 * fase paralel. Idempoten - tick berulang aman.
 *
 * Pakai:
 *   pnpm sync:hot-viewed-slots
 *
 * DATABASE_URL harus menunjuk DB target (staging/production).
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import SETELAH dotenv load (container -> env.ts validasi env). Container
// dipakai agar wiring (blocklist, app_settings) identik dengan Worker.
const { closeDb } = await import('../shared/database/drizzle/client');
const { syncHotViewedSlotsUseCase } = await import('../composition/container');

export async function syncHotViewedSlots() {
  const startedAt = Date.now();
  const result = await syncHotViewedSlotsUseCase.execute(new Date(), { force: true });
  logger.info(
    { ...result, durationMs: Date.now() - startedAt },
    'hot viewed slots sync selesai',
  );
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  syncHotViewedSlots()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Hot viewed slots sync gagal - slot lama tetap dilayani, tick berikutnya mengejar');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
