import { normalizeTujumanLemma } from '@/modules/tujuman/domain/normalize-guess';
import { GoneError, NotFoundError } from '@/shared/errors/app-error';
import type {
  MerangkaiMode,
  MerangkaiSessionStatus,
} from '@/shared/database/drizzle/schema/merangkai.schema';
import { seedMerangkaiBoard } from '../domain/board-generator';
import {
  MERANGKAI_CHALLENGE_SECONDS,
  MERANGKAI_CHALLENGE_TARGET,
  MERANGKAI_COMBO_BONUS_SECONDS,
  MERANGKAI_COMBO_WINDOW_MS,
  MERANGKAI_MAX_WORD_LEN,
  MERANGKAI_MIN_WORD_LEN,
  MERANGKAI_POOL_MIN_COUNT,
  MERANGKAI_MAX_SUBMITS_PER_SESSION_WINDOW,
  MERANGKAI_SUBMIT_WINDOW_MS,
} from '../domain/merangkai-constants';
import {
  isValidHexPath,
  readChainFromBoard,
  type HexCell,
} from '../domain/hex-grid';
import { cryptoRng, mulberry32 } from '../domain/random';
import { refillAfterWord } from '../domain/refill-hybrid';
import type { MerangkaiRepository } from '../domain/repositories/merangkai.repository';

export type MerangkaiStartWire = {
  session_id: string;
  mode: MerangkaiMode;
  grid: string[];
  expires_at: string;
  found_count: number;
  status: 'in_progress' | 'won' | 'lost' | 'expired';
  target?: number;
  ends_at?: string;
};

export type MerangkaiSessionWire = MerangkaiStartWire & {
  found: { normalized: string; word_id: string; lemma: string }[];
  seconds_remaining?: number;
};

export type MerangkaiSubmitWire =
  | {
      ok: true;
      word_length: number;
      found_count: number;
      target?: number;
      replacements: { r: number; c: number; letter: string }[];
      status: 'in_progress' | 'won' | 'lost';
      seconds_remaining?: number;
      combo_bonus_seconds?: number;
    }
  | {
      ok: false;
      code: string;
      hint?: string;
    };

const SESSION_TTL_MS = 4 * 60 * 60 * 1000;

export class MerangkaiUseCases {
  constructor(private readonly repo: MerangkaiRepository) {}

  async auditPoolGate(): Promise<{ count: number; ok: boolean }> {
    const count = await this.repo.countPoolEligible();
    return { count, ok: count >= MERANGKAI_POOL_MIN_COUNT };
  }

  async startSession(input: {
    mode: MerangkaiMode;
    viewerKey: string;
    now?: Date;
    rng?: () => number;
  }): Promise<MerangkaiStartWire> {
    const now = input.now ?? new Date();
    const pool = await this.repo.listPoolWords();
    const rng = input.rng ?? cryptoRng();
    let seed = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      seed = seedMerangkaiBoard(pool, rng);
      if (seed) break;
    }
    if (!seed) {
      throw new GoneError(
        'MERANGKAI_SEED_FAILED',
        'Board belum bisa dibuat. Coba lagi sebentar ya.',
      );
    }

    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    const endsAt =
      input.mode === 'challenge'
        ? new Date(now.getTime() + MERANGKAI_CHALLENGE_SECONDS * 1000)
        : null;
    const row = await this.repo.insertSession({
      viewerKey: input.viewerKey,
      mode: input.mode,
      board: seed.board,
      privateState: {
        reserve_queue: seed.reserveQueue,
        pool_normalized: [...seed.poolSet],
      },
      targetCount: input.mode === 'challenge' ? MERANGKAI_CHALLENGE_TARGET : null,
      endsAt,
      expiresAt,
    });

    return this.toStartWire(row, now);
  }

  async getSession(input: {
    sessionId: string;
    viewerKey: string;
    now?: Date;
  }): Promise<MerangkaiSessionWire> {
    const now = input.now ?? new Date();
    const row = await this.repo.findSession(input.sessionId, input.viewerKey);
    if (!row) {
      throw new NotFoundError('SESSION_NOT_FOUND', 'Sesi Merangkai tidak ditemukan.');
    }
    await this.syncSessionLifecycle(row, now);
    const base = this.toStartWire(row, now);
    return {
      ...base,
      found: row.found.map((f) => ({
        normalized: f.normalized,
        word_id: f.word_id,
        lemma: f.lemma,
      })),
      seconds_remaining: this.secondsRemaining(row, now),
    };
  }

  async submitWord(input: {
    sessionId: string;
    viewerKey: string;
    submitId: string;
    cells: HexCell[];
    now?: Date;
    rng?: () => number;
  }): Promise<MerangkaiSubmitWire> {
    const cached = await this.repo.findSubmit(input.submitId);
    if (cached) {
      return cached as MerangkaiSubmitWire;
    }

    const now = input.now ?? new Date();
    const row = await this.repo.findSession(input.sessionId, input.viewerKey);
    if (!row) {
      throw new NotFoundError('SESSION_NOT_FOUND', 'Sesi Merangkai tidak ditemukan.');
    }
    await this.syncSessionLifecycle(row, now);

    if (row.status !== 'in_progress') {
      const fail: MerangkaiSubmitWire = { ok: false, code: 'SESSION_GONE' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    if (row.expiresAt.getTime() <= now.getTime()) {
      const fail: MerangkaiSubmitWire = { ok: false, code: 'SESSION_GONE' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    const since = new Date(now.getTime() - MERANGKAI_SUBMIT_WINDOW_MS);
    const recentSubmits = await this.repo.countSubmitsSince(row.id, since);
    if (recentSubmits >= MERANGKAI_MAX_SUBMITS_PER_SESSION_WINDOW) {
      return { ok: false, code: 'SUBMIT_THROTTLED' };
    }

    if (!isValidHexPath(input.cells)) {
      const fail: MerangkaiSubmitWire = { ok: false, code: 'BAD_PATH' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    if (input.cells.length > MERANGKAI_MAX_WORD_LEN) {
      const fail: MerangkaiSubmitWire = { ok: false, code: 'TOO_LONG' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    const raw = readChainFromBoard(row.board, input.cells);
    const normalized = normalizeTujumanLemma(raw);

    if (normalized.length < MERANGKAI_MIN_WORD_LEN) {
      const fail: MerangkaiSubmitWire = { ok: false, code: 'TOO_SHORT' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    if (row.found.some((f) => f.normalized === normalized)) {
      const fail: MerangkaiSubmitWire = { ok: false, code: 'ALREADY_FOUND' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    const lookup = await this.repo.lookupLemma(normalized);
    if (lookup.kind === 'variant') {
      const fail: MerangkaiSubmitWire = {
        ok: false,
        code: 'VARIANT_OF',
        hint: lookup.baseLemma,
      };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    if (lookup.kind === 'missing') {
      await this.repo.recordDictMiss({
        normalizedLemma: normalized,
        sessionId: row.id,
      });
      const fail: MerangkaiSubmitWire = { ok: false, code: 'NOT_IN_DICT' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    const playable = await this.repo.isLemmaPlayable(normalized);
    if (!playable) {
      await this.repo.recordDictMiss({
        normalizedLemma: normalized,
        sessionId: row.id,
      });
      const fail: MerangkaiSubmitWire = { ok: false, code: 'NOT_IN_DICT' };
      await this.repo.saveSubmit({
        submitId: input.submitId,
        sessionId: row.id,
        response: fail,
      });
      return fail;
    }

    const board = [...row.board];
    const foundSet = new Set(row.found.map((f) => f.normalized));
    foundSet.add(normalized);
    const poolSet = new Set(row.privateState.pool_normalized);
    const rng = input.rng ?? cryptoRng();
    const { replacements, reserveQueue } = refillAfterWord(
      board,
      input.cells,
      row.privateState.reserve_queue,
      poolSet,
      foundSet,
      row.privateState.pool_normalized,
      rng,
    );

    const found = [
      ...row.found,
      {
        normalized,
        word_id: lookup.wordId,
        lemma: lookup.lemma,
      },
    ];

    let comboStreak = row.comboStreak;
    let endsAt = row.endsAt;
    let comboBonusSeconds = 0;
    if (
      row.lastWordAt &&
      now.getTime() - row.lastWordAt.getTime() <= MERANGKAI_COMBO_WINDOW_MS
    ) {
      comboStreak += 1;
    } else {
      comboStreak = 1;
    }
    if (
      row.mode === 'challenge' &&
      comboStreak >= 3 &&
      endsAt
    ) {
      comboBonusSeconds = MERANGKAI_COMBO_BONUS_SECONDS;
      endsAt = new Date(endsAt.getTime() + comboBonusSeconds * 1000);
      comboStreak = 0;
    }

    let status: MerangkaiSessionStatus = row.status;
    if (
      row.mode === 'challenge' &&
      row.targetCount &&
      found.length >= row.targetCount
    ) {
      status = 'won';
    }

    await this.repo.updateSession({
      id: row.id,
      board,
      found,
      privateState: {
        pool_normalized: row.privateState.pool_normalized,
        reserve_queue: reserveQueue,
      },
      status,
      comboStreak,
      lastWordAt: now,
      endsAt,
    });

    const response: MerangkaiSubmitWire = {
      ok: true,
      word_length: normalized.length,
      found_count: found.length,
      ...(row.targetCount ? { target: row.targetCount } : {}),
      replacements,
      status,
      ...(row.mode === 'challenge' && endsAt
        ? {
            seconds_remaining: Math.max(
              0,
              Math.ceil((endsAt.getTime() - now.getTime()) / 1000),
            ),
          }
        : {}),
      ...(comboBonusSeconds > 0
        ? { combo_bonus_seconds: comboBonusSeconds }
        : {}),
    };

    await this.repo.saveSubmit({
      submitId: input.submitId,
      sessionId: row.id,
      response,
    });
    return response;
  }

  private secondsRemaining(
    row: Awaited<ReturnType<MerangkaiRepository['findSession']>> & object,
    now: Date,
  ): number | undefined {
    if (row.mode !== 'challenge' || !row.endsAt) return undefined;
    return Math.max(0, Math.ceil((row.endsAt.getTime() - now.getTime()) / 1000));
  }

  /** Persist expired session TTL atau challenge timeout (timer server). */
  private async syncSessionLifecycle(
    row: NonNullable<Awaited<ReturnType<MerangkaiRepository['findSession']>>>,
    now: Date,
  ): Promise<void> {
    if (row.status !== 'in_progress') return;
    let next: MerangkaiSessionStatus | null = null;
    if (row.expiresAt.getTime() <= now.getTime()) {
      next = 'expired';
    } else if (
      row.mode === 'challenge' &&
      row.endsAt &&
      row.endsAt.getTime() <= now.getTime()
    ) {
      next = 'lost';
    }
    if (!next) return;
    row.status = next;
    await this.repo.updateSession({
      id: row.id,
      board: row.board,
      found: row.found,
      privateState: row.privateState,
      status: next,
      comboStreak: row.comboStreak,
      lastWordAt: row.lastWordAt,
      endsAt: row.endsAt,
    });
  }

  private toStartWire(
    row: NonNullable<Awaited<ReturnType<MerangkaiRepository['findSession']>>>,
    now: Date,
  ): MerangkaiStartWire {
    return {
      session_id: row.id,
      mode: row.mode,
      grid: row.board,
      expires_at: row.expiresAt.toISOString(),
      found_count: row.found.length,
      status: row.status,
      ...(row.targetCount ? { target: row.targetCount } : {}),
      ...(row.endsAt ? { ends_at: row.endsAt.toISOString() } : {}),
      ...(row.mode === 'challenge'
        ? { seconds_remaining: this.secondsRemaining(row, now) }
        : {}),
    } as MerangkaiStartWire;
  }
}

/** Test helper */
export function testRng(seed: number): () => number {
  return mulberry32(seed);
}