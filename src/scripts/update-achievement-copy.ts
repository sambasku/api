import 'dotenv/config';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { closeDb, db, type AppDatabase } from '@/shared/database/drizzle/client';
import { achievements } from '@/shared/database/drizzle/schema';
import {
  parseApplyFlag,
  planAchievementCopy,
  PREVIOUS_ACHIEVEMENT_COPY,
  type AchievementCopy,
} from './achievement-copy';
import { SEED_ACHIEVEMENTS } from './seed-achievements';

/**
 * Sekali jalan: ganti title/description katalog achievement yang masih memakai
 * teks seed lama ke teks seed baru. Kolom lain tidak disentuh.
 *
 * - Default dry run: hanya mencetak lama -> baru. Menulis hanya dengan --apply.
 * - Idempotent: baris yang sudah memakai teks baru dilewati.
 * - Baris yang title atau description-nya sudah dikurasi admin dilewati dan
 *   dilaporkan.
 *
 * Jalankan: pnpm db:update-achievement-copy [--apply]
 * (DATABASE_URL harus menunjuk DB target).
 *
 * GitHub Actions: workflow `update-achievement-copy.yml`
 * (workflow_dispatch: target staging | production, apply default false).
 */
const TAG = '[update-achievement-copy]';

export interface UpdateAchievementCopyResult {
  planned: number;
  updated: number;
  upToDate: string[];
  curated: string[];
  missing: string[];
}

function format(copy: AchievementCopy): string {
  return `"${copy.title}" | "${copy.description}"`;
}

export async function updateAchievementCopy(
  database: AppDatabase,
  { apply, log = console.log }: { apply: boolean; log?: (line: string) => void },
): Promise<UpdateAchievementCopyResult> {
  log(`${TAG} mulai apply=${apply}`);

  const rows = await database
    .select({
      id: achievements.id,
      code: achievements.code,
      title: achievements.title,
      description: achievements.description,
    })
    .from(achievements)
    .where(
      and(
        inArray(achievements.code, Object.keys(PREVIOUS_ACHIEVEMENT_COPY)),
        isNull(achievements.deletedAt),
      ),
    );

  const result: UpdateAchievementCopyResult = {
    planned: 0,
    updated: 0,
    upToDate: [],
    curated: [],
    missing: [],
  };

  for (const item of planAchievementCopy(rows, SEED_ACHIEVEMENTS)) {
    switch (item.status) {
      case 'up_to_date':
        result.upToDate.push(item.code);
        log(`  = ${item.code}: sudah teks baru`);
        break;
      case 'missing':
        result.missing.push(item.code);
        log(`  ? ${item.code}: tidak ada atau sudah dihapus`);
        break;
      case 'curated':
        result.curated.push(item.code);
        log(`  ! ${item.code}: DILEWATI, beda dari teks seed lama: ${format(item.current)}`);
        break;
      case 'update': {
        result.planned += 1;
        log(`  ~ ${item.code}: ${format(item.from)} -> ${format(item.to)}`);
        if (!apply) break;
        // Syarat teks lama diulang di WHERE: edit admin yang masuk setelah
        // SELECT di atas tidak boleh tertimpa.
        const written = await database
          .update(achievements)
          .set({ ...item.to, updatedAt: new Date() })
          .where(
            and(
              eq(achievements.id, item.id),
              eq(achievements.title, item.from.title),
              eq(achievements.description, item.from.description),
              isNull(achievements.deletedAt),
            ),
          )
          .returning({ id: achievements.id });
        if (written.length > 0) {
          result.updated += 1;
        } else {
          result.curated.push(item.code);
          log(`  ! ${item.code}: DILEWATI, berubah saat skrip berjalan`);
        }
        break;
      }
    }
  }

  log(
    `${TAG} selesai kandidat=${result.planned} diubah=${result.updated} ` +
      `sudah_baru=${result.upToDate.length} dilewati=${result.curated.length} ` +
      `tidak_ada=${result.missing.length}`,
  );
  if (!apply) log(`${TAG} DRY RUN: tidak ada data yang diubah. Tambahkan --apply untuk menulis.`);
  return result;
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  try {
    await updateAchievementCopy(db, { apply: parseApplyFlag(process.argv.slice(2)) });
  } catch (err) {
    console.error(`${TAG} gagal`, err);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}
