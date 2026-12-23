import { wibDateString } from '@/modules/word/application/use-cases/get-word-of-day.use-case';
import type {
  TujumanGuessRow,
  TujumanPlayStatus,
} from '@/shared/database/drizzle/schema/tujuman.schema';
import {
  ConflictError,
  GoneError,
} from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import { computeTujumanTiles } from '../domain/tiles';
import { isTujumanSnapshotPlayable } from '../domain/is-tujuman-lemma-playable';
import {
  normalizeTujumanGuess,
  normalizeTujumanLemma,
} from '../domain/normalize-guess';
import type {
  TujumanExtraClueSnapshot,
  TujumanPuzzleSnapshot,
} from '../domain/tujuman-puzzle';
import type { TujumanPlayRecord, TujumanRepository } from '../domain/repositories/tujuman.repository';
import { pickPoolCandidate } from './pick-pool-candidate';
import {
  tujumanViewerCanHoldDaily,
  resolveDailyTujumanPuzzle,
} from './resolve-daily-puzzle';

export type TujumanPlayWire = {
  status: 'in_progress' | 'won' | 'lost';
  remaining: number;
  guesses: TujumanGuessRow[];
  solution?: string;
};

export type TujumanTodayWire = {
  mode: 'daily';
  date: string;
  puzzle_id: string;
  letter_count: number;
  clue: string;
  clue_kind: 'translation' | 'definition';
  more_clues: TujumanExtraClueSnapshot[];
  play: TujumanPlayWire;
} | null;

export type TujumanPracticeWire = {
  mode: 'practice';
  puzzle_id: string;
  letter_count: number;
  clue: string;
  clue_kind: 'translation' | 'definition';
  more_clues: TujumanExtraClueSnapshot[];
  play: TujumanPlayWire;
  /** true bila melanjutkan latihan in_progress, bukan puzzle baru. */
  resumed?: boolean;
} | null;

export type TujumanGuessResult = {
  status: 'ok' | 'invalid';
  reason?: string;
  message?: string;
  hint?: string | null;
  tiles: ('correct' | 'present' | 'absent')[] | null;
  remaining: number;
  play_status: 'in_progress' | 'won' | 'lost';
  solution: string | null;
  /** true bila tebakan belum lemma kamus (tetap ok + makan nyawa). */
  not_in_dict?: boolean;
};

function serializePlay(
  play: TujumanPlayRecord | null,
  revealSolution: boolean,
): TujumanPlayWire {
  if (!play) {
    return { status: 'in_progress', remaining: 6, guesses: [] };
  }
  const wire: TujumanPlayWire = {
    status: play.status,
    remaining: play.remaining,
    guesses: play.guesses.filter((g) => g.status === 'ok'),
  };
  if (revealSolution || play.status !== 'in_progress') {
    wire.solution = play.solutionLemma ?? undefined;
  }
  return wire;
}

function publicPuzzle(
  snapshot: TujumanPuzzleSnapshot,
  play: TujumanPlayRecord | null,
): Omit<TujumanPuzzleSnapshot, 'lemma' | 'word_id'> & { play: TujumanPlayWire } {
  const reveal = play?.status === 'won' || play?.status === 'lost';
  return {
    puzzle_id: snapshot.puzzle_id,
    letter_count: snapshot.letter_count,
    clue: snapshot.clue,
    clue_kind: snapshot.clue_kind,
    more_clues: snapshot.more_clues ?? [],
    date: snapshot.date,
    mode: snapshot.mode,
    play: serializePlay(play, reveal),
  };
}

function practiceWireFromSnapshot(
  snapshot: TujumanPuzzleSnapshot,
  play: TujumanPlayRecord | null,
  resumed: boolean,
): NonNullable<TujumanPracticeWire> {
  const body = publicPuzzle(snapshot, play);
  return {
    mode: 'practice',
    puzzle_id: body.puzzle_id,
    letter_count: body.letter_count,
    clue: body.clue,
    clue_kind: body.clue_kind,
    more_clues: body.more_clues ?? [],
    play: body.play,
    resumed: resumed ? true : undefined,
  };
}

export class TujumanUseCases {
  constructor(private readonly repo: TujumanRepository) {}

  async getToday(
    viewerKey: string,
    now: Date = new Date(),
  ): Promise<TujumanTodayWire> {
    const snapshot = await resolveDailyTujumanPuzzle(this.repo, viewerKey, now);
    if (!snapshot) return null;
    const date = wibDateString(now);
    const play = await this.repo.findPlay(snapshot.puzzle_id, viewerKey);
  const body = publicPuzzle(snapshot, play);
    return {
      mode: 'daily',
      date,
      puzzle_id: body.puzzle_id,
      letter_count: body.letter_count,
      clue: body.clue,
      clue_kind: body.clue_kind,
      more_clues: body.more_clues ?? [],
      play: body.play,
    };
  }

  async getPractice(
    viewerKey: string,
    now: Date = new Date(),
  ): Promise<TujumanPracticeWire> {
    const active = await this.repo.findLatestInProgressPractice(viewerKey);
    if (active) {
      const snapshot = await this.repo.getPuzzleSnapshot(active.puzzleId);
      if (
        snapshot?.mode === 'practice' &&
        isTujumanSnapshotPlayable(snapshot)
      ) {
        const play = await this.repo.findPlay(active.puzzleId, viewerKey);
        return practiceWireFromSnapshot(snapshot, play, true);
      }
    }

    const date = wibDateString(now);
    const assignment = tujumanViewerCanHoldDaily(viewerKey)
      ? await this.repo.getDailyAssignment(viewerKey, date)
      : null;
    const exclude = assignment ? [assignment.word_id] : [];
    let round = await this.repo.getHistoryRound();
    let candidates = await this.repo.listPoolCandidates(exclude, round);
    if (candidates.length === 0 && exclude.length > 0) {
      candidates = await this.repo.listPoolCandidates([], round);
    }
    if (candidates.length === 0) return null;

    const seed = `${generateId()}:${viewerKey}`;
    const picked = await pickPoolCandidate(candidates, seed);
    const snapshot: TujumanPuzzleSnapshot = {
      puzzle_id: generateId(),
      word_id: picked.wordId,
      lemma: picked.lemma,
      letter_count: picked.letterCount,
      clue: picked.clue,
      clue_kind: picked.clueKind,
      more_clues: picked.moreClues,
      mode: 'practice',
    };
    await this.repo.savePuzzleSnapshot(snapshot);
    const play = await this.repo.ensurePlay({
      puzzleId: snapshot.puzzle_id,
      viewerKey,
      mode: 'practice',
      dailyDate: null,
    });
    return practiceWireFromSnapshot(snapshot, play, false);
  }

  async submitGuess(input: {
    puzzleId: string;
    guess: string;
    guessId: string;
    viewerKey: string;
    now?: Date;
  }): Promise<TujumanGuessResult> {
    const now = input.now ?? new Date();
    const today = wibDateString(now);
    const snapshot = await this.repo.getPuzzleSnapshot(input.puzzleId);
    if (!snapshot) {
      throw new GoneError('PUZZLE_GONE', 'Puzzle tidak dikenali');
    }
    if (snapshot.mode === 'daily' && snapshot.date && snapshot.date !== today) {
      throw new GoneError('PUZZLE_GONE', 'Puzzle harian ini sudah lewat');
    }
    if (!isTujumanSnapshotPlayable(snapshot)) {
      throw new GoneError(
        'PUZZLE_GONE',
        'Puzzle ini tidak bisa dilanjutkan. Buka ulang Tujuman ya',
      );
    }

    const mode = snapshot.mode === 'practice' ? 'practice' : 'daily';
    const play = await this.repo.ensurePlay({
      puzzleId: input.puzzleId,
      viewerKey: input.viewerKey,
      mode,
      dailyDate: snapshot.date ?? null,
    });

    // Sebelum cek selesai: retry tebakan penutup harus dapat hasil aslinya.
    const prior = await this.repo.findGuessInPlay(play.id, input.guessId);
    if (prior) {
      const fresh =
        (await this.repo.findPlay(input.puzzleId, input.viewerKey)) ?? play;
      return replayFromRow(prior, fresh, snapshot);
    }
    if (await this.repo.guessIdExists(input.guessId)) {
      const row = await this.repo.findGuessInPlay(play.id, input.guessId);
      if (row) {
        const fresh =
          (await this.repo.findPlay(input.puzzleId, input.viewerKey)) ?? play;
        return replayFromRow(row, fresh, snapshot);
      }
    }

    if (play.status !== 'in_progress') {
      throw new ConflictError(
        'ALREADY_FINISHED',
        'Puzzle ini sudah selesai',
      );
    }

    const normalized = normalizeTujumanGuess(input.guess);
  const answer = normalizeTujumanLemma(snapshot.lemma);

    if (normalized.length !== snapshot.letter_count) {
      return invalidResponse('WRONG_LENGTH', 'Panjang tebakan belum pas', play);
    }

    const priorGuess = play.guesses.find(
      (g) => g.status === 'ok' && normalizeTujumanGuess(g.guess) === normalized,
    );
    if (priorGuess) {
      return invalidResponse('ALREADY_GUESSED', 'Kamu sudah pernah menebak kata ini', play);
    }

    const lookup = await this.repo.lookupLemma(normalized);
    if (lookup.kind === 'variant') {
      return {
        status: 'invalid',
        reason: 'VARIANT_OF',
        message: 'Ini bentuk lain dari kata dasar',
        hint: lookup.baseLemma,
        tiles: null,
        remaining: play.remaining,
        play_status: play.status,
        solution: null,
      };
    }
    const notInDict = lookup.kind === 'missing';

    const tiles = computeTujumanTiles(answer, normalized);
    // Lemma jawaban selalu published → missing tidak bisa menang.
    const won = !notInDict && normalized === answer;
    let remaining = play.remaining;
    let status: TujumanPlayStatus = play.status;
    let solutionLemma: string | null = play.solutionLemma;
    const guessRow: TujumanGuessRow = {
      guess: normalized,
      guess_id: input.guessId,
      tiles,
      status: 'ok',
      ...(notInDict ? { not_in_dict: true } : {}),
    };

    if (won) {
      status = 'won';
      solutionLemma = snapshot.lemma;
    } else {
      remaining -= 1;
      if (remaining <= 0) {
        status = 'lost';
        remaining = 0;
        solutionLemma = snapshot.lemma;
      }
    }

    const guesses = [...play.guesses, guessRow];
    await this.repo.persistGuess({
      playId: play.id,
      guessId: input.guessId,
      remaining,
      status,
      guesses,
      solutionLemma,
    });

    if (notInDict) {
      await this.repo.recordDictMiss({
        normalizedLemma: normalized,
        puzzleId: input.puzzleId,
      });
    }

    return {
      status: 'ok',
      tiles,
      remaining,
      play_status: status,
      solution: status === 'won' || status === 'lost' ? snapshot.lemma : null,
      ...(notInDict ? { not_in_dict: true } : {}),
    };
  }
}

function invalidResponse(
  reason: string,
  message: string,
  play: TujumanPlayRecord,
): TujumanGuessResult {
  return {
    status: 'invalid',
    reason,
    message,
    hint: null,
    tiles: null,
    remaining: play.remaining,
    play_status: play.status,
    solution: null,
  };
}

function replayFromRow(
  row: TujumanGuessRow,
  play: TujumanPlayRecord,
  snapshot: TujumanPuzzleSnapshot,
): TujumanGuessResult {
  if (row.status === 'invalid') {
    return {
      status: 'invalid',
      reason: row.reason,
      message:
        row.reason === 'NOT_IN_DICT'
          ? 'Kata belum ada di kamus'
          : row.reason === 'WRONG_LENGTH'
            ? 'Panjang tebakan belum pas'
            : 'Tebakan ditolak',
      hint: null,
      tiles: null,
      remaining: play.remaining,
      play_status: play.status,
      solution: null,
    };
  }
  return {
    status: 'ok',
    tiles: row.tiles,
    remaining: play.remaining,
    play_status: play.status,
    solution:
      play.status === 'won' || play.status === 'lost' ? snapshot.lemma : null,
    ...(row.not_in_dict ? { not_in_dict: true } : {}),
  };
}