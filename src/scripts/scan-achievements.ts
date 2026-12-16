/**
 * Scan achievement dari CLI (Dagu `api/ops/dagu/achievement-scan.yaml`, 6 jam,
 * dan GitHub Actions manual trigger).
 *
 * Tanpa argumen: `RunDueAchievementScanUseCase` yang sama dengan cron Worker
 * minus due-check 6 jam (force): scan SEMUA katalog aktif yang punya source
 * komputabel, award ke user yang cocok, notifikasi inbox, tulis
 * `achievements_last_scan_at` + audit. Idempoten - award yang sudah ada tidak
 * dobel. Exit 0 = sukses, 1 = gagal (Dagu menandai run gagal).
 *
 * Pakai:
 *   pnpm scan:achievements            # semua katalog aktif
 *   pnpm scan:achievements angkatan-ke-1   # hanya 1 kode (bisa diulang)
 *
 * DATABASE_URL harus menunjuk DB target (staging/production).
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';

// Import client SETELAH dotenv load (client -> env.ts validasi env).
const { db, closeDb } = await import('../shared/database/drizzle/client');
const { AchievementRepositoryImpl } = await import(
  '../modules/achievement/infrastructure/achievement.repository.impl'
);
const { ScanAchievementUseCase } = await import(
  '../modules/achievement/application/use-cases/scan-achievement.use-case'
);
const { RunDueAchievementScanUseCase } = await import(
  '../modules/achievement/application/use-cases/run-due-achievement-scan.use-case'
);
const { AppSettingsRepositoryImpl } = await import(
  '../modules/legal/infrastructure/app-settings.repository.impl'
);
const { RecordInboxNotificationUseCase } = await import(
  '../modules/notification/application/use-cases/record-inbox-notification.use-case'
);
const { NotificationRepositoryImpl } = await import(
  '../modules/notification/infrastructure/notification.repository.impl'
);
const { AuditLogRepositoryImpl } = await import(
  '../modules/audit/infrastructure/audit-log.repository.impl'
);

/** Maks kandidat per achievement per scan (backfill bertahap). */
const SCAN_BATCH_LIMIT = 1000;

export async function scanAchievements(codes: string[] = []) {
  const repo = new AchievementRepositoryImpl(db);
  const inbox = new RecordInboxNotificationUseCase(new NotificationRepositoryImpl(db));
  const auditRepo = new AuditLogRepositoryImpl(db);
  const scan = new ScanAchievementUseCase(repo, inbox, auditRepo);

  // Tanpa kode = use case yang sama dengan cron Worker (katalog penuh, tulis
  // last_scan_at + audit). force: jadwal ditentukan Dagu, bukan due-check.
  if (codes.length === 0) {
    const startedAt = Date.now();
    const result = await new RunDueAchievementScanUseCase(
      repo,
      scan,
      new AppSettingsRepositoryImpl(db),
      auditRepo,
    ).execute(new Date(), { force: true });
    logger.info({ ...result, durationMs: Date.now() - startedAt }, 'achievement scan selesai');
    return result;
  }

  const catalog = await repo.listAdmin({ limit: 100, onlyActive: true });
  let targets = catalog.items.filter((a) => a.criteria.source !== 'manual');
  if (codes.length > 0) {
    targets = targets.filter((a) => codes.includes(a.code));
    if (targets.length === 0) {
      logger.warn(
        `Tidak ada achievement aktif dengan kode: ${codes.join(', ')} (source bukan manual)`,
      );
    }
  }

  let scanned = 0;
  let awarded = 0;
  for (const achievement of targets) {
    const result = await scan.execute({ achievement, limit: SCAN_BATCH_LIMIT });
    scanned += result.scanned;
    awarded += result.awarded;
    logger.info(
      `Scan ${achievement.code}: kandidat ${result.scanned}, award baru ${result.awarded}`,
    );
  }

  logger.info(`Selesai: ${targets.length} katalog, ${scanned} kandidat, ${awarded} award baru`);
  return { targets: targets.length, scanned, awarded };
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  const codes = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  scanAchievements(codes)
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch(async (err) => {
      logger.error(err, 'Scan achievement gagal - pastikan database up dan sudah dimigrate');
      await closeDb().catch(() => {});
      process.exit(1);
    });
}
