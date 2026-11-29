import { wibDateString } from '@/modules/word/application/use-cases/get-word-of-day.use-case';
import { generateId } from '@/shared/utils/ulid';
import type { PetakatePuzzleSnapshot } from '../domain/petakate-puzzle';
import type { PetakateRepository } from '../domain/repositories/petakate.repository';
import { pickPoolCandidate } from './pick-pool-candidate';

export async function resolveDailyPetakatePuzzle(
  repo: PetakateRepository,
  now: Date,
): Promise<PetakatePuzzleSnapshot | null> {
  const date = wibDateString(now);
  const existing = await repo.getDailySnapshot(date);
  if (existing) return existing;

  let round = await repo.getHistoryRound();
  let candidates = await repo.listPoolCandidates([], round);
  if (candidates.length === 0) {
    await repo.clearHistoryRound(round);
    round += 1;
    await repo.setHistoryRound(round);
    candidates = await repo.listPoolCandidates([], round);
  }
  if (candidates.length === 0) return null;

  const picked = await pickPoolCandidate(candidates, date);
  const snapshot: PetakatePuzzleSnapshot = {
    puzzle_id: generateId(),
    word_id: picked.wordId,
    lemma: picked.lemma,
    letter_count: picked.letterCount,
    clue: picked.clue,
    clue_kind: picked.clueKind,
    date,
    mode: 'daily',
  };

  await repo.saveDailySnapshot(date, snapshot);
  await repo.recordHistoryWord(picked.wordId, date, round);
  const afterRace = await repo.getDailySnapshot(date);
  return afterRace ?? snapshot;
}