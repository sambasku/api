/**
 * Sinkron snapshot chip Rekomendasi / FYP (#472) dari CLI.
 *
 * Dipicu Dagu (`dagu-sync/feed-trending.yaml`, tiap 15 menit) di host yang
 * sama dengan sqld. Tidak lewat Worker: batas subrequest/CPU Cloudflare tidak
 * berlaku. Idempoten - tiap run menulis generation baru, 2 generation
 * terakhir disimpan.
 *
 * Pakai:
 *   pnpm sync:feed-trending
 *
 * DATABASE_URL harus menunjuk DB target (staging/production).
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import client SETELAH dotenv load (client -> env.ts validasi env).
const { db, closeDb } = await import('../shared/database/drizzle/client');
const { SyncFeedTrendingUseCase } = await import(
  '../modules/feed-trending/application/sync-feed-trending.use-case'
);
const { FeedTrendingRepositoryImpl } = await import(
  '../modules/feed-trending/infrastructure/feed-trending.repository.impl'
);
const { WordTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/word.source'
);
const { PlaceTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/place.source'
);
const { CuisineTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/cuisine.source'
);
const { KaryaTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/karya.source'
);
const { UsahaTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/usaha.source'
);
const { ArticleTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/article.source'
);
const { EventTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/event.source'
);
const { PantunTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/pantun.source'
);
const { TuturAdatTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/tutur-adat.source'
);
const { BekesahTrendingSource } = await import(
  '../modules/feed-trending/infrastructure/sources/bekesah.source'
);

export async function syncFeedTrending() {
  const startedAt = Date.now();
  const uc = new SyncFeedTrendingUseCase(
    // Registry sumber: tipe baru = satu baris di sini (docs/api/82-api-feed-trending.md).
    [
      new WordTrendingSource(db),
      new PlaceTrendingSource(db),
      new CuisineTrendingSource(db),
      new KaryaTrendingSource(db),
      new UsahaTrendingSource(db),
      new ArticleTrendingSource(db),
      new EventTrendingSource(db),
      new PantunTrendingSource(db),
      new TuturAdatTrendingSource(db),
      new BekesahTrendingSource(db),
    ],
    new FeedTrendingRepositoryImpl(db),
  );
  const result = await uc.execute();
  logger.info(
    { ...result, durationMs: Date.now() - startedAt },
    'sync feed trending selesai',
  );
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  syncFeedTrending()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Sync feed trending gagal - snapshot lama tetap dipakai');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
