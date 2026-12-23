import { and, desc, eq, gte, isNull, notExists, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  commentBlocklistWords,
  contributions,
  merangkaiDailyBoards,
  merangkaiDailyLeaderboard,
  merangkaiDictMisses,
  merangkaiSessions,
  merangkaiSubmits,
  users,
  words,
  wordVariants,
} from '@/shared/database/drizzle/schema';
import type {
  MerangkaiFoundRow,
  MerangkaiPrivateState,
  MerangkaiSessionStatus,
  MerangkaiSubmitResponseWire,
} from '@/shared/database/drizzle/schema/merangkai.schema';
import { feedSafeUsageLabelsSql } from '@/shared/database/drizzle/usage-label-filters';
import { generateId } from '@/shared/utils/ulid';
import { toMerangkaiPoolWord } from '../domain/merangkai-pool-word';
import type {
  LemmaLookup,
  MerangkaiDailyLeaderboardRow,
  MerangkaiRepository,
  MerangkaiSessionRecord,
} from '../domain/repositories/merangkai.repository';
import { MERANGKAI_MISS_DEDUPE_MS } from '../domain/merangkai-constants';

const LETTER_COUNT_SQL = sql<number>`length(replace(replace(replace(${words.lemma}, ' ', ''), ',', ''), '-', ''))`;

function toSession(row: typeof merangkaiSessions.$inferSelect): MerangkaiSessionRecord {
  return {
    id: row.id,
    viewerKey: row.viewerKey,
    mode: row.mode,
    status: row.status,
    board: row.boardJson,
    found: row.foundJson ?? [],
    privateState: row.privateStateJson,
    targetCount: row.targetCount,
    endsAt: row.endsAt,
    comboStreak: row.comboStreak,
    lastWordAt: row.lastWordAt,
    expiresAt: row.expiresAt,
    dailyDate: row.dailyDate,
    refillStyle: row.refillStyle,
  };
}

function scoreBetter(
  a: { foundCount: number; secondsRemaining: number },
  b: { foundCount: number; secondsRemaining: number },
): boolean {
  if (a.foundCount !== b.foundCount) return a.foundCount > b.foundCount;
  return a.secondsRemaining > b.secondsRemaining;
}

export class MerangkaiRepositoryImpl implements MerangkaiRepository {
  constructor(private readonly db: AppDatabase) {}

  private eligibleConditions() {
    return [
      eq(words.status, 'published'),
      eq(words.isVerified, true),
      eq(words.wordType, 'word'),
      eq(words.lemmaAllowsComma, false),
      isNull(words.deletedAt),
      feedSafeUsageLabelsSql(),
      notExists(
        this.db
          .select({ word: commentBlocklistWords.word })
          .from(commentBlocklistWords)
          .where(
            and(
              isNull(commentBlocklistWords.deletedAt),
              sql`${commentBlocklistWords.word} = lower(${words.lemma})`,
            ),
          ),
      ),
      sql`${LETTER_COUNT_SQL} between 3 and 8`,
      sql`instr(${words.lemma}, ' ') = 0`,
      sql`instr(${words.lemma}, ',') = 0`,
      sql`instr(${words.lemma}, '-') = 0`,
      sql`lower(${words.lemma}) not glob '*[^a-z]*'`,
    ];
  }

  async countPoolEligible(): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(words)
      .where(and(...this.eligibleConditions()));
    return Number(row?.n ?? 0);
  }

  async listPoolWords() {
    const rows = await this.db
      .select({ id: words.id, lemma: words.lemma })
      .from(words)
      .where(and(...this.eligibleConditions()));
    const out = [];
    for (const row of rows) {
      const parsed = toMerangkaiPoolWord(row.id, row.lemma);
      if (parsed) out.push(parsed);
    }
    return out;
  }

  async isLemmaPlayable(normalized: string): Promise<boolean> {
    const lower = normalized.toLowerCase();
    const [row] = await this.db
      .select({ id: words.id })
      .from(words)
      .where(
        and(
          ...this.eligibleConditions(),
          sql`lower(replace(replace(replace(${words.lemma}, ' ', ''), ',', ''), '-', '')) = ${lower}`,
        ),
      )
      .limit(1);
    return !!row;
  }

  async lookupLemma(normalizedGuess: string): Promise<LemmaLookup> {
    const lower = normalizedGuess.toLowerCase();
    const [word] = await this.db
      .select({ id: words.id, lemma: words.lemma })
      .from(words)
      .where(
        and(
          eq(words.status, 'published'),
          eq(words.wordType, 'word'),
          isNull(words.deletedAt),
          sql`lower(replace(replace(replace(${words.lemma}, ' ', ''), ',', ''), '-', '')) = ${lower}`,
        ),
      )
      .limit(1);
    if (word) {
      return { kind: 'lemma', wordId: word.id, lemma: word.lemma };
    }

    const [variant] = await this.db
      .select({ lemma: words.lemma })
      .from(wordVariants)
      .innerJoin(words, eq(words.id, wordVariants.wordId))
      .where(
        and(
          sql`lower(trim(${wordVariants.form})) = ${lower}`,
          isNull(wordVariants.deletedAt),
          eq(words.status, 'published'),
          isNull(words.deletedAt),
        ),
      )
      .limit(1);
    if (variant) {
      return { kind: 'variant', baseLemma: variant.lemma };
    }
    return { kind: 'missing' };
  }

  async recordDictMiss(input: {
    normalizedLemma: string;
    sessionId: string;
    skipIfRecentMs?: number;
  }): Promise<void> {
    const dedupeMs = input.skipIfRecentMs ?? MERANGKAI_MISS_DEDUPE_MS;
    const now = new Date();
    const [existing] = await this.db
      .select({ lastSeenAt: merangkaiDictMisses.lastSeenAt })
      .from(merangkaiDictMisses)
      .where(eq(merangkaiDictMisses.normalizedLemma, input.normalizedLemma))
      .limit(1);
    if (
      existing?.lastSeenAt &&
      now.getTime() - existing.lastSeenAt.getTime() < dedupeMs
    ) {
      return;
    }

    const lower = input.normalizedLemma.toLowerCase();
    const [pending] = await this.db
      .select({ id: contributions.id })
      .from(contributions)
      .innerJoin(words, eq(words.id, contributions.entityId))
      .where(
        and(
          eq(contributions.entityType, 'word'),
          eq(contributions.status, 'pending'),
          isNull(contributions.deletedAt),
          eq(words.status, 'pending_review'),
          isNull(words.deletedAt),
          sql`lower(replace(replace(replace(${words.lemma}, ' ', ''), ',', ''), '-', '')) = ${lower}`,
        ),
      )
      .limit(1);

    const hasPending = !!pending;
    await this.db
      .insert(merangkaiDictMisses)
      .values({
        id: generateId(),
        normalizedLemma: input.normalizedLemma,
        hitCount: 1,
        hasPendingContribution: hasPending,
        pendingContributionId: pending?.id ?? null,
        sampleSessionId: input.sessionId,
        firstSeenAt: now,
        lastSeenAt: now,
      })
      .onConflictDoUpdate({
        target: merangkaiDictMisses.normalizedLemma,
        set: {
          hitCount: sql`${merangkaiDictMisses.hitCount} + 1`,
          hasPendingContribution: hasPending,
          pendingContributionId: pending?.id ?? null,
          sampleSessionId: input.sessionId,
          lastSeenAt: now,
        },
      });
  }

  async getDailyBoard(dailyDate: string) {
    const [row] = await this.db
      .select()
      .from(merangkaiDailyBoards)
      .where(eq(merangkaiDailyBoards.dailyDate, dailyDate))
      .limit(1);
    if (!row) return null;
    return {
      board: row.boardJson,
      privateState: row.privateStateJson,
    };
  }

  async tryInsertDailyBoard(input: {
    dailyDate: string;
    board: string[];
    privateState: MerangkaiPrivateState;
  }) {
    const payload = {
      board: input.board,
      privateState: input.privateState,
    };
    const inserted = await this.db
      .insert(merangkaiDailyBoards)
      .values({
        dailyDate: input.dailyDate,
        boardJson: input.board,
        privateStateJson: input.privateState,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ dailyDate: merangkaiDailyBoards.dailyDate });
    if (inserted.length > 0) return payload;
    return null;
  }

  async upsertDailyLeaderboardEntry(input: {
    dailyDate: string;
    viewerKey: string;
    userId: string | null;
    foundCount: number;
    secondsRemaining: number;
    status: MerangkaiSessionStatus;
  }): Promise<void> {
    const [existing] = await this.db
      .select()
      .from(merangkaiDailyLeaderboard)
      .where(
        and(
          eq(merangkaiDailyLeaderboard.dailyDate, input.dailyDate),
          eq(merangkaiDailyLeaderboard.viewerKey, input.viewerKey),
        ),
      )
      .limit(1);
    const now = new Date();
    if (!existing) {
      await this.db.insert(merangkaiDailyLeaderboard).values({
        id: generateId(),
        dailyDate: input.dailyDate,
        viewerKey: input.viewerKey,
        userId: input.userId,
        foundCount: input.foundCount,
        secondsRemaining: input.secondsRemaining,
        status: input.status,
        updatedAt: now,
      });
      return;
    }
    if (
      !scoreBetter(
        {
          foundCount: input.foundCount,
          secondsRemaining: input.secondsRemaining,
        },
        {
          foundCount: existing.foundCount,
          secondsRemaining: existing.secondsRemaining,
        },
      )
    ) {
      return;
    }
    await this.db
      .update(merangkaiDailyLeaderboard)
      .set({
        foundCount: input.foundCount,
        secondsRemaining: input.secondsRemaining,
        status: input.status,
        userId: input.userId ?? existing.userId,
        updatedAt: now,
      })
      .where(eq(merangkaiDailyLeaderboard.id, existing.id));
  }

  async listDailyLeaderboard(
    dailyDate: string,
    limit: number,
  ): Promise<MerangkaiDailyLeaderboardRow[]> {
    const rows = await this.db
      .select({
        viewerKey: merangkaiDailyLeaderboard.viewerKey,
        foundCount: merangkaiDailyLeaderboard.foundCount,
        secondsRemaining: merangkaiDailyLeaderboard.secondsRemaining,
        status: merangkaiDailyLeaderboard.status,
        username: users.username,
        displayName: users.displayName,
      })
      .from(merangkaiDailyLeaderboard)
      .leftJoin(users, eq(merangkaiDailyLeaderboard.userId, users.id))
      .where(eq(merangkaiDailyLeaderboard.dailyDate, dailyDate))
      .orderBy(
        desc(merangkaiDailyLeaderboard.foundCount),
        desc(merangkaiDailyLeaderboard.secondsRemaining),
      )
      .limit(limit);
    return rows.map((row, i) => ({
      rank: i + 1,
      viewerKey: row.viewerKey,
      username: row.username,
      displayName: row.displayName,
      foundCount: row.foundCount,
      secondsRemaining: row.secondsRemaining,
      status: row.status,
    }));
  }

  async insertSession(input: {
    viewerKey: string;
    mode: import('@/shared/database/drizzle/schema/merangkai.schema').MerangkaiMode;
    board: string[];
    privateState: MerangkaiPrivateState;
    targetCount: number | null;
    endsAt: Date | null;
    expiresAt: Date;
    dailyDate?: string | null;
    refillStyle?: import('@/shared/database/drizzle/schema/merangkai.schema').MerangkaiRefillStyle;
  }): Promise<MerangkaiSessionRecord> {
    const id = generateId();
    const now = new Date();
    await this.db.insert(merangkaiSessions).values({
      id,
      viewerKey: input.viewerKey,
      mode: input.mode,
      status: 'in_progress',
      boardJson: input.board,
      foundJson: [],
      privateStateJson: input.privateState,
      targetCount: input.targetCount,
      endsAt: input.endsAt,
      comboStreak: 0,
      lastWordAt: null,
      expiresAt: input.expiresAt,
      dailyDate: input.dailyDate ?? null,
      refillStyle: input.refillStyle ?? 'replace',
      createdAt: now,
      updatedAt: now,
    });
    const row = await this.findSession(id, input.viewerKey);
    if (!row) throw new Error('merangkai session insert failed');
    return row;
  }

  async findSession(
    id: string,
    viewerKey: string,
  ): Promise<MerangkaiSessionRecord | null> {
    const [row] = await this.db
      .select()
      .from(merangkaiSessions)
      .where(and(eq(merangkaiSessions.id, id), eq(merangkaiSessions.viewerKey, viewerKey)))
      .limit(1);
    return row ? toSession(row) : null;
  }

  async updateSession(input: {
    id: string;
    board: string[];
    found: MerangkaiFoundRow[];
    privateState: MerangkaiPrivateState;
    status: MerangkaiSessionStatus;
    comboStreak: number;
    lastWordAt: Date | null;
    endsAt: Date | null;
    submit?: { submitId: string; response: MerangkaiSubmitResponseWire };
  }): Promise<void> {
    const update = this.db
      .update(merangkaiSessions)
      .set({
        boardJson: input.board,
        foundJson: input.found,
        privateStateJson: input.privateState,
        status: input.status,
        comboStreak: input.comboStreak,
        lastWordAt: input.lastWordAt,
        endsAt: input.endsAt,
        updatedAt: new Date(),
      })
      .where(eq(merangkaiSessions.id, input.id));
    if (!input.submit) {
      await update;
      return;
    }
    await this.db.batch([
      this.db.insert(merangkaiSubmits).values({
        submitId: input.submit.submitId,
        sessionId: input.id,
        responseJson: input.submit.response,
        createdAt: new Date(),
      }),
      update,
    ]);
  }

  async countSubmitsSince(sessionId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(merangkaiSubmits)
      .where(
        and(
          eq(merangkaiSubmits.sessionId, sessionId),
          gte(merangkaiSubmits.createdAt, since),
        ),
      );
    return Number(row?.n ?? 0);
  }

  async findSubmit(submitId: string): Promise<MerangkaiSubmitResponseWire | null> {
    const [row] = await this.db
      .select({ responseJson: merangkaiSubmits.responseJson })
      .from(merangkaiSubmits)
      .where(eq(merangkaiSubmits.submitId, submitId))
      .limit(1);
    return row?.responseJson ?? null;
  }

  async saveSubmit(input: {
    submitId: string;
    sessionId: string;
    response: MerangkaiSubmitResponseWire;
  }): Promise<void> {
    await this.db
      .insert(merangkaiSubmits)
      .values({
        submitId: input.submitId,
        sessionId: input.sessionId,
        responseJson: input.response,
        createdAt: new Date(),
      })
      .onConflictDoNothing();
  }
}