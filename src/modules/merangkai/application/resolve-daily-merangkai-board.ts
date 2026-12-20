import { seedMerangkaiBoard } from '../domain/board-generator';
import { merangkaiDailyRng } from '../domain/daily-seed';
import type { MerangkaiPoolWord } from '../domain/merangkai-pool-word';
import type { MerangkaiPrivateState } from '@/shared/database/drizzle/schema/merangkai.schema';
import type { MerangkaiRepository } from '../domain/repositories/merangkai.repository';

export type DailyMerangkaiBoard = {
  board: string[];
  privateState: MerangkaiPrivateState;
};

export async function resolveDailyMerangkaiBoard(input: {
  repo: MerangkaiRepository;
  dailyDate: string;
  dailySecret: string;
  pool: MerangkaiPoolWord[];
}): Promise<DailyMerangkaiBoard> {
  const existing = await input.repo.getDailyBoard(input.dailyDate);
  if (existing) return existing;

  const rng = merangkaiDailyRng(input.dailyDate, input.dailySecret);
  let seed = null;
  for (let attempt = 0; attempt < 25; attempt++) {
    seed = seedMerangkaiBoard(input.pool, rng);
    if (seed) break;
  }
  if (!seed) {
    throw new Error('MERANGKAI_DAILY_SEED_FAILED');
  }

  const board: DailyMerangkaiBoard = {
    board: seed.board,
    privateState: {
      reserve_queue: seed.reserveQueue,
      pool_normalized: [...seed.poolSet],
    },
  };

  const inserted = await input.repo.tryInsertDailyBoard({
    dailyDate: input.dailyDate,
    board: board.board,
    privateState: board.privateState,
  });
  if (inserted) return inserted;

  const again = await input.repo.getDailyBoard(input.dailyDate);
  if (!again) throw new Error('MERANGKAI_DAILY_BOARD_RACE');
  return again;
}