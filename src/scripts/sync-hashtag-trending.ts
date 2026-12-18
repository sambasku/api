/**
 * Sinkron snapshot "Sedang dibicarakan" (#508) dari CLI.
 *
 * Dipicu Dagu (`dagu-sync/hashtag-trending.yaml`, tiap 15 menit) di host yang
 * sama dengan sqld. Tidak lewat Worker. Idempoten - tiap run menulis
 * generation baru; 2 generation terakhir disimpan. Kandidat kosong / gagal
 * tidak menimpa snapshot lama.
 *
 * Pakai:
 *   pnpm sync:hashtag-trending
 *
 * DATABASE_URL harus menunjuk DB target (staging/production).
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

const { db, closeDb } = await import('../shared/database/drizzle/client');
const { SyncHashtagTrendingUseCase } = await import(
  '../modules/hashtag/application/sync-hashtag-trending.use-case'
);
const { HashtagTrendingRepositoryImpl } = await import(
  '../modules/hashtag/infrastructure/hashtag-trending.repository.impl'
);

export async function syncHashtagTrending() {
  const startedAt = Date.now();
  const uc = new SyncHashtagTrendingUseCase(
    new HashtagTrendingRepositoryImpl(db),
  );
  const result = await uc.execute();
  logger.info(
    { ...result, durationMs: Date.now() - startedAt },
    'sync hashtag trending selesai',
  );
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  syncHashtagTrending()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Sync hashtag trending gagal - snapshot lama tetap dipakai');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
