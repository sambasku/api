import type {
  MerangkaiFoundRow,
  MerangkaiMode,
  MerangkaiPrivateState,
  MerangkaiRefillStyle,
  MerangkaiSessionStatus,
  MerangkaiSubmitResponseWire,
} from '@/shared/database/drizzle/schema/merangkai.schema';
import type { MerangkaiPoolWord } from '../merangkai-pool-word';

export type LemmaLookup =
  | { kind: 'lemma'; wordId: string; lemma: string }
  | { kind: 'variant'; baseLemma: string }
  | { kind: 'missing' };

export type MerangkaiSessionRecord = {
  id: string;
  viewerKey: string;
  mode: MerangkaiMode;
  status: MerangkaiSessionStatus;
  board: string[];
  found: MerangkaiFoundRow[];
  privateState: MerangkaiPrivateState;
  targetCount: number | null;
  endsAt: Date | null;
  comboStreak: number;
  lastWordAt: Date | null;
  expiresAt: Date;
  dailyDate: string | null;
  refillStyle: MerangkaiRefillStyle;
};

export type MerangkaiDailyLeaderboardRow = {
  rank: number;
  viewerKey: string;
  username: string | null;
  displayName: string | null;
  foundCount: number;
  secondsRemaining: number;
  status: MerangkaiSessionStatus;
};

export interface MerangkaiRepository {
  countPoolEligible(): Promise<number>;
  listPoolWords(): Promise<MerangkaiPoolWord[]>;
  lookupLemma(normalizedGuess: string): Promise<LemmaLookup>;
  recordDictMiss(input: {
    normalizedLemma: string;
    sessionId: string;
    skipIfRecentMs?: number;
  }): Promise<void>;
  getDailyBoard(
    dailyDate: string,
  ): Promise<{ board: string[]; privateState: MerangkaiPrivateState } | null>;
  tryInsertDailyBoard(input: {
    dailyDate: string;
    board: string[];
    privateState: MerangkaiPrivateState;
  }): Promise<{ board: string[]; privateState: MerangkaiPrivateState } | null>;
  upsertDailyLeaderboardEntry(input: {
    dailyDate: string;
    viewerKey: string;
    userId: string | null;
    foundCount: number;
    secondsRemaining: number;
    status: MerangkaiSessionStatus;
  }): Promise<void>;
  listDailyLeaderboard(
    dailyDate: string,
    limit: number,
  ): Promise<MerangkaiDailyLeaderboardRow[]>;
  insertSession(input: {
    viewerKey: string;
    mode: MerangkaiMode;
    board: string[];
    privateState: MerangkaiPrivateState;
    targetCount: number | null;
    endsAt: Date | null;
    expiresAt: Date;
    dailyDate?: string | null;
    refillStyle?: MerangkaiRefillStyle;
  }): Promise<MerangkaiSessionRecord>;
  findSession(id: string, viewerKey: string): Promise<MerangkaiSessionRecord | null>;
  updateSession(input: {
    id: string;
    board: string[];
    found: MerangkaiFoundRow[];
    privateState: MerangkaiPrivateState;
    status: MerangkaiSessionStatus;
    comboStreak: number;
    lastWordAt: Date | null;
    endsAt: Date | null;
    /** Ditulis atomik dengan sesi supaya retry `submit_id` selalu ketemu. */
    submit?: { submitId: string; response: MerangkaiSubmitResponseWire };
  }): Promise<void>;
  findSubmit(submitId: string): Promise<MerangkaiSubmitResponseWire | null>;
  countSubmitsSince(sessionId: string, since: Date): Promise<number>;
  saveSubmit(input: {
    submitId: string;
    sessionId: string;
    response: MerangkaiSubmitResponseWire;
  }): Promise<void>;
  isLemmaPlayable(normalized: string): Promise<boolean>;
}