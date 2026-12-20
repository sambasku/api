import type {
  MerangkaiFoundRow,
  MerangkaiMode,
  MerangkaiPrivateState,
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
  insertSession(input: {
    viewerKey: string;
    mode: MerangkaiMode;
    board: string[];
    privateState: MerangkaiPrivateState;
    targetCount: number | null;
    endsAt: Date | null;
    expiresAt: Date;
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