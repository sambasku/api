import { wibDateString } from '@/modules/word/application/use-cases/get-word-of-day.use-case';
import { generateId } from '@/shared/utils/ulid';
import type { PetakatePuzzleSnapshot } from '../domain/petakate-puzzle';
import type { PetakateRepository } from '../domain/repositories/petakate.repository';

/** Akun login atau perangkat. IP bersama tidak membakar kata harian. */
export function petakateViewerCanHoldDaily(viewerKey: string): boolean {
  return viewerKey.startsWith('u:') || viewerKey.startsWith('d:');
}

export async function resolveDailyPetakatePuzzle(
  repo: PetakateRepository,
  viewerKey: string,
  now: Date,
): Promise<PetakatePuzzleSnapshot | null> {
  if (!petakateViewerCanHoldDaily(viewerKey)) return null;

  const date = wibDateString(now);
  const existing = await repo.getDailyAssignment(viewerKey, date);
  if (existing) return existing;

  const prior = await repo.findViewerDailyPlay(viewerKey, date);
  if (prior) {
    const round = await repo.getHistoryRound();
    await repo.backfillDailyAssignment({
      viewerKey,
      date,
      round,
      snapshot: prior,
    });
    return (await repo.getDailyAssignment(viewerKey, date)) ?? prior;
  }

  let reset = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const again = await repo.getDailyAssignment(viewerKey, date);
    if (again) return again;

    let round = await repo.getHistoryRound();
    const picked = await repo.pickDailyCandidate(round, date);
    if (!picked) {
      if (reset) return null;
      await repo.clearHistoryRound(round);
      round += 1;
      await repo.setHistoryRound(round);
      reset = true;
      continue;
    }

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
    const claim = await repo.claimDailyAssignment({
      viewerKey,
      date,
      round,
      snapshot,
    });
    if (claim === 'word_taken') continue;
    if (claim === 'viewer_taken') {
      return repo.getDailyAssignment(viewerKey, date);
    }
    await repo.savePuzzleSnapshot(snapshot);
    return snapshot;
  }

  return repo.getDailyAssignment(viewerKey, date);
}
