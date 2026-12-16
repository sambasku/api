/**
 * Job leaderboard dari CLI (Dagu `api/ops/dagu/leaderboard.yaml`, tiap 15 menit).
 *
 * Memanggil `RunDueLeaderboardJobsUseCase` yang sama dengan cron Worker:
 * finalize minggu due, refresh current.json (due-check 6 jam), chunk snapshot
 * XP. Idempoten - tick berulang aman (due-check di use case).
 *
 * Pakai:
 *   pnpm run:leaderboard-jobs
 *
 * DATABASE_URL (+ LEADERBOARD_GITHUB_*) harus menunjuk env target.
 * Exit code 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import SETELAH dotenv load (container -> env.ts validasi env). Container
// dipakai agar wiring (storage GitHub, hook lencana leaderboard_top) identik
// dengan Worker.
const { closeDb } = await import('../shared/database/drizzle/client');
const { runDueLeaderboardJobsUseCase } = await import('../composition/container');

export async function runLeaderboardJobs() {
  const startedAt = Date.now();
  const result = await runDueLeaderboardJobsUseCase.execute();
  logger.info(
    {
      refreshed: result.refreshed,
      finalized: result.finalized,
      finalized_week_ids: result.finalizedWeekIds,
      durationMs: Date.now() - startedAt,
    },
    'leaderboard jobs selesai',
  );
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  runLeaderboardJobs()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Leaderboard jobs gagal - tick berikutnya mengejar (idempoten)');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
