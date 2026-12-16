/**
 * Purge view Jinye yatim dari CLI (Dagu `api/ops/dagu/jinye-circle-purge.yaml`,
 * tiap jam).
 *
 * Memanggil use case yang sama dengan cron Worker (`runDueJinyeCirclePurge`):
 * hapus baris `jinye_views` yang Jinye targetnya tidak lagi `published`.
 * Idempoten - tick berulang aman, tick ganda (Worker + Dagu) aman.
 *
 * Pakai:
 *   pnpm purge:jinye-views
 *
 * DATABASE_URL harus menunjuk DB target (staging/production).
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import SETELAH dotenv load (client -> env.ts validasi env).
const { db, closeDb } = await import('../shared/database/drizzle/client');
const { JinyeRepositoryImpl } = await import(
  '../modules/jinye/infrastructure/jinye.repository.impl'
);
const { PurgeExpiredJinyeViewsUseCase } = await import(
  '../modules/jinye/application/use-cases/purge-expired-jinye-views.use-case'
);

export async function purgeJinyeViews() {
  const startedAt = Date.now();
  const result = await new PurgeExpiredJinyeViewsUseCase(new JinyeRepositoryImpl(db)).execute();
  logger.info({ ...result, durationMs: Date.now() - startedAt }, 'purge jinye views selesai');
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  purgeJinyeViews()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Purge jinye views gagal - tick berikutnya mengejar (idempoten)');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
