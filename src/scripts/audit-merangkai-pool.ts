/**
 * Hitung lemma pool Merangkai (panjang normalize 3-8). Gate sebelum rollout penuh.
 *
 * Pakai:
 *   pnpm audit:merangkai-pool
 *
 * DATABASE_URL harus menunjuk DB target. Exit 0 jika count >= MERANGKAI_POOL_MIN_COUNT.
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { logger } from '@/shared/logging/logger';
import { MERANGKAI_POOL_MIN_COUNT } from '@/modules/merangkai/domain/merangkai-constants';

const { db, closeDb } = await import('../shared/database/drizzle/client');
const { MerangkaiRepositoryImpl } = await import(
  '../modules/merangkai/infrastructure/merangkai.repository.impl'
);

async function main(): Promise<number> {
  const repo = new MerangkaiRepositoryImpl(db);
  const count = await repo.countPoolEligible();
  const ok = count >= MERANGKAI_POOL_MIN_COUNT;
  logger.info('merangkai_pool_audit', {
    count,
    minRequired: MERANGKAI_POOL_MIN_COUNT,
    ok,
  });
  await closeDb();
  return ok ? 0 : 1;
}

const entry = pathToFileURL(resolve(process.argv[1] ?? '')).href;
if (import.meta.url === entry) {
  const code = await main();
  process.exit(code);
}