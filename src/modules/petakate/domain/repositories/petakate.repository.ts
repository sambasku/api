import type { PetakateGuessRow, PetakateMode, PetakatePlayStatus } from '@/shared/database/drizzle/schema/petakate.schema';
import type { PetakatePuzzleSnapshot } from '../petakate-puzzle';

export type PetakatePoolCandidate = {
  wordId: string;
  lemma: string;
  letterCount: number;
  clue: string;
  clueKind: 'translation' | 'definition';
};

export type PetakatePlayRecord = {
  id: string;
  puzzleId: string;
  viewerKey: string;
  mode: PetakateMode;
  dailyDate: string | null;
  remaining: number;
  status: PetakatePlayStatus;
  guesses: PetakateGuessRow[];
  solutionLemma: string | null;
};

export type LemmaLookup =
  | { kind: 'lemma'; wordId: string; lemma: string }
  | { kind: 'variant'; baseLemma: string }
  | { kind: 'missing' };

export interface PetakateRepository {
  getDailySnapshot(date: string): Promise<PetakatePuzzleSnapshot | null>;
  saveDailySnapshot(date: string, snapshot: PetakatePuzzleSnapshot): Promise<void>;
  savePuzzleSnapshot(snapshot: PetakatePuzzleSnapshot): Promise<void>;
  getPuzzleSnapshot(puzzleId: string): Promise<PetakatePuzzleSnapshot | null>;

  getHistoryRound(): Promise<number>;
  setHistoryRound(round: number): Promise<void>;
  clearHistoryRound(round: number): Promise<void>;
  recordHistoryWord(wordId: string, usedOn: string, round: number): Promise<void>;

  getDailyAssignment(viewerKey: string, date: string): Promise<PetakatePuzzleSnapshot | null>;
  findViewerDailyPlay(viewerKey: string, date: string): Promise<PetakatePuzzleSnapshot | null>;
  backfillDailyAssignment(input: {
    viewerKey: string;
    date: string;
    round: number;
    snapshot: PetakatePuzzleSnapshot;
  }): Promise<void>;
  claimDailyAssignment(input: {
    viewerKey: string;
    date: string;
    round: number;
    snapshot: PetakatePuzzleSnapshot;
  }): Promise<'ok' | 'viewer_taken' | 'word_taken'>;
  /** Satu batch acak. Null = tidak ada kata corpus di luar history + assignment hari ini. */
  pickDailyCandidate(round: number, date: string): Promise<PetakatePoolCandidate | null>;

  listPoolCandidates(excludeWordIds: readonly string[], round: number): Promise<PetakatePoolCandidate[]>;

  findPlay(puzzleId: string, viewerKey: string): Promise<PetakatePlayRecord | null>;
  ensurePlay(input: {
    puzzleId: string;
    viewerKey: string;
    mode: PetakateMode;
    dailyDate: string | null;
  }): Promise<PetakatePlayRecord>;

  guessIdExists(guessId: string): Promise<boolean>;
  findGuessInPlay(playId: string, guessId: string): Promise<PetakateGuessRow | null>;

  persistGuess(input: {
    playId: string;
    guessId: string;
    remaining: number;
    status: PetakatePlayStatus;
    guesses: PetakateGuessRow[];
    solutionLemma: string | null;
  }): Promise<void>;

  lookupLemma(normalizedGuess: string): Promise<LemmaLookup>;

  /** Upsert miss kamus + refresh flag antrian usulan pending. */
  recordDictMiss(input: {
    normalizedLemma: string;
    puzzleId: string;
  }): Promise<void>;
}