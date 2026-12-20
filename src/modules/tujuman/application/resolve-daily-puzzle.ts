import { wibDateString } from '@/modules/word/application/use-cases/get-word-of-day.use-case';
import { generateId } from '@/shared/utils/ulid';
import { isTujumanSnapshotPlayable } from '../domain/is-tujuman-lemma-playable';
import type { TujumanPuzzleSnapshot } from '../domain/tujuman-puzzle';
import type { TujumanRepository } from '../domain/repositories/tujuman.repository';

/** Akun login atau perangkat. IP bersama tidak membakar kata harian. */
export function tujumanViewerCanHoldDaily(viewerKey: string): boolean {
  return viewerKey.startsWith('u:') || viewerKey.startsWith('d:');
}

async function shouldKeepUnplayableSnapshot(
  repo: TujumanRepository,
  viewerKey: string,
  snapshot: TujumanPuzzleSnapshot,
): Promise<boolean> {
  const play = await repo.findPlay(snapshot.puzzle_id, viewerKey);
  return play?.status === 'won' || play?.status === 'lost';
}

export async function resolveDailyTujumanPuzzle(
  repo: TujumanRepository,
  viewerKey: string,
  now: Date,
): Promise<TujumanPuzzleSnapshot | null> {
  if (!tujumanViewerCanHoldDaily(viewerKey)) return null;

  const date = wibDateString(now);
  const existing = await repo.getDailyAssignment(viewerKey, date);
  if (existing) {
    if (isTujumanSnapshotPlayable(existing)) return existing;
    if (await shouldKeepUnplayableSnapshot(repo, viewerKey, existing)) {
      return existing;
    }
    await repo.discardInvalidDailyAssignment(viewerKey, date);
  }

  const prior = await repo.findViewerDailyPlay(viewerKey, date);
  if (prior) {
    if (!isTujumanSnapshotPlayable(prior)) {
      if (await shouldKeepUnplayableSnapshot(repo, viewerKey, prior)) {
        return prior;
      }
      await repo.discardInvalidDailyAssignment(viewerKey, date);
    } else {
      const round = await repo.getHistoryRound();
      await repo.backfillDailyAssignment({
        viewerKey,
        date,
        round,
        snapshot: prior,
      });
      return (await repo.getDailyAssignment(viewerKey, date)) ?? prior;
    }
  }

  let reset = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const again = await repo.getDailyAssignment(viewerKey, date);
    if (again) {
      if (isTujumanSnapshotPlayable(again)) return again;
      if (await shouldKeepUnplayableSnapshot(repo, viewerKey, again)) {
        return again;
      }
      await repo.discardInvalidDailyAssignment(viewerKey, date);
      continue;
    }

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
    if (
      !isTujumanSnapshotPlayable({
        lemma: picked.lemma,
        letter_count: picked.letterCount,
      })
    ) {
      continue;
    }

    const snapshot: TujumanPuzzleSnapshot = {
      puzzle_id: generateId(),
      word_id: picked.wordId,
      lemma: picked.lemma,
      letter_count: picked.letterCount,
      clue: picked.clue,
      clue_kind: picked.clueKind,
      more_clues: picked.moreClues,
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
      const taken = await repo.getDailyAssignment(viewerKey, date);
      if (!taken) continue;
      if (isTujumanSnapshotPlayable(taken)) return taken;
      if (await shouldKeepUnplayableSnapshot(repo, viewerKey, taken)) {
        return taken;
      }
      await repo.discardInvalidDailyAssignment(viewerKey, date);
      continue;
    }
    await repo.savePuzzleSnapshot(snapshot);
    return snapshot;
  }

  const last = await repo.getDailyAssignment(viewerKey, date);
  if (!last) return null;
  if (isTujumanSnapshotPlayable(last)) return last;
  if (await shouldKeepUnplayableSnapshot(repo, viewerKey, last)) return last;
  return null;
}
