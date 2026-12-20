import type { TujumanGuessRow, TujumanMode, TujumanPlayStatus } from '@/shared/database/drizzle/schema/tujuman.schema';
import type { TujumanExtraClueSnapshot, TujumanPuzzleSnapshot } from '../tujuman-puzzle';

export type TujumanPoolCandidate = {
  wordId: string;
  lemma: string;
  letterCount: number;
  clue: string;
  clueKind: 'translation' | 'definition';
  moreClues: TujumanExtraClueSnapshot[];
};

export type TujumanPlayRecord = {
  id: string;
  puzzleId: string;
  viewerKey: string;
  mode: TujumanMode;
  dailyDate: string | null;
  remaining: number;
  status: TujumanPlayStatus;
  guesses: TujumanGuessRow[];
  solutionLemma: string | null;
};

export type LemmaLookup =
  | { kind: 'lemma'; wordId: string; lemma: string }
  | { kind: 'variant'; baseLemma: string }
  | { kind: 'missing' };

export interface TujumanRepository {
  getDailySnapshot(date: string): Promise<TujumanPuzzleSnapshot | null>;
  saveDailySnapshot(date: string, snapshot: TujumanPuzzleSnapshot): Promise<void>;
  savePuzzleSnapshot(snapshot: TujumanPuzzleSnapshot): Promise<void>;
  getPuzzleSnapshot(puzzleId: string): Promise<TujumanPuzzleSnapshot | null>;

  getHistoryRound(): Promise<number>;
  setHistoryRound(round: number): Promise<void>;
  clearHistoryRound(round: number): Promise<void>;
  recordHistoryWord(wordId: string, usedOn: string, round: number): Promise<void>;

  getDailyAssignment(viewerKey: string, date: string): Promise<TujumanPuzzleSnapshot | null>;
  findViewerDailyPlay(viewerKey: string, date: string): Promise<TujumanPuzzleSnapshot | null>;
  /** Buang assignment + play harian jelek (lemma non-huruf) supaya resolve bisa pick ulang. */
  discardInvalidDailyAssignment(viewerKey: string, date: string): Promise<void>;
  backfillDailyAssignment(input: {
    viewerKey: string;
    date: string;
    round: number;
    snapshot: TujumanPuzzleSnapshot;
  }): Promise<void>;
  claimDailyAssignment(input: {
    viewerKey: string;
    date: string;
    round: number;
    snapshot: TujumanPuzzleSnapshot;
  }): Promise<'ok' | 'viewer_taken' | 'word_taken'>;
  /** Satu batch acak. Null = tidak ada kata corpus di luar history + assignment hari ini. */
  pickDailyCandidate(round: number, date: string): Promise<TujumanPoolCandidate | null>;

  listPoolCandidates(excludeWordIds: readonly string[], round: number): Promise<TujumanPoolCandidate[]>;

  findLatestInProgressPractice(
    viewerKey: string,
  ): Promise<{ puzzleId: string } | null>;
  findPlay(puzzleId: string, viewerKey: string): Promise<TujumanPlayRecord | null>;
  ensurePlay(input: {
    puzzleId: string;
    viewerKey: string;
    mode: TujumanMode;
    dailyDate: string | null;
  }): Promise<TujumanPlayRecord>;

  guessIdExists(guessId: string): Promise<boolean>;
  findGuessInPlay(playId: string, guessId: string): Promise<TujumanGuessRow | null>;

  persistGuess(input: {
    playId: string;
    guessId: string;
    remaining: number;
    status: TujumanPlayStatus;
    guesses: TujumanGuessRow[];
    solutionLemma: string | null;
  }): Promise<void>;

  lookupLemma(normalizedGuess: string): Promise<LemmaLookup>;

  /** Upsert miss kamus + refresh flag antrian usulan pending. */
  recordDictMiss(input: {
    normalizedLemma: string;
    puzzleId: string;
  }): Promise<void>;
}