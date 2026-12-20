import { and, desc, eq, inArray, isNull, notExists, notInArray, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import { FEED_EXCLUDED_USAGE_LABELS } from '@/shared/constants/usage-labels';
import {
  commentBlocklistWords,
  contributions,
  languages,
  meanings,
  meaningTranslations,
  tujumanDailyAssignments,
  tujumanDictMisses,
  tujumanGuesses,
  tujumanHistory,
  tujumanPlays,
  words,
  wordVariants,
} from '@/shared/database/drizzle/schema';
import type { TujumanGuessRow, TujumanPlayStatus } from '@/shared/database/drizzle/schema/tujuman.schema';
import { feedSafeUsageLabelsSql } from '@/shared/database/drizzle/usage-label-filters';
import { generateId } from '@/shared/utils/ulid';
import {
  clueGrams,
  pickPrimaryAndMoreClues,
  type ClueMeaningCandidate,
} from '../domain/clue';
import type { TujumanPuzzleSnapshot } from '../domain/tujuman-puzzle';
import { TUJUMAN_HISTORY_ROUND_KEY } from '../domain/tujuman-puzzle';
import type {
  LemmaLookup,
  TujumanPlayRecord,
  TujumanPoolCandidate,
  TujumanRepository,
} from '../domain/repositories/tujuman.repository';
import {
  tujumanDailySettingKey,
  tujumanPuzzleSettingKey,
} from '../domain/tujuman-puzzle';
import type { AppSettingsRepository } from '@/modules/legal/domain/repositories/app-settings.repository';

const LETTER_COUNT_SQL = sql<number>`length(replace(replace(replace(${words.lemma}, ' ', ''), ',', ''), '-', ''))`;
const CLUE_LOOKUP_CHUNK = 200;

function clueHitsBanned(text: string, banned: readonly string[]): boolean {
  if (banned.length === 0) return false;
  return applyBlocklistFilter(text, [...banned]) !== text;
}

function parseSnapshot(raw: string | null): TujumanPuzzleSnapshot | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TujumanPuzzleSnapshot;
  } catch {
    return null;
  }
}

function toPlayRecord(
  row: typeof tujumanPlays.$inferSelect,
): TujumanPlayRecord {
  return {
    id: row.id,
    puzzleId: row.puzzleId,
    viewerKey: row.viewerKey,
    mode: row.mode,
    dailyDate: row.dailyDate,
    remaining: row.remaining,
    status: row.status,
    guesses: row.guessesJson ?? [],
    solutionLemma: row.solutionLemma,
  };
}

export class TujumanRepositoryImpl implements TujumanRepository {
  constructor(
    private readonly db: AppDatabase,
    private readonly settings: AppSettingsRepository,
    private readonly blocklist: Pick<CommentBlocklistRepository, 'listAllActiveWords'>,
  ) {}

  async getDailySnapshot(date: string): Promise<TujumanPuzzleSnapshot | null> {
    const raw = await this.settings.getValue(tujumanDailySettingKey(date));
    return parseSnapshot(raw);
  }

  async saveDailySnapshot(
    date: string,
    snapshot: TujumanPuzzleSnapshot,
  ): Promise<void> {
    const body = JSON.stringify({ ...snapshot, date, mode: 'daily' });
    await this.settings.setIfAbsent(tujumanDailySettingKey(date), body, {
      type: 'string',
      description: `Tujuman harian ${date}`,
    });
    await this.settings.setIfAbsent(tujumanPuzzleSettingKey(snapshot.puzzle_id), body, {
      type: 'string',
      description: `Tujuman puzzle ${snapshot.puzzle_id}`,
    });
  }

  async savePuzzleSnapshot(snapshot: TujumanPuzzleSnapshot): Promise<void> {
    const body = JSON.stringify(snapshot);
    await this.settings.setIfAbsent(
      tujumanPuzzleSettingKey(snapshot.puzzle_id),
      body,
      {
        type: 'string',
        description: `Tujuman puzzle ${snapshot.puzzle_id}`,
      },
    );
  }

  async getPuzzleSnapshot(puzzleId: string): Promise<TujumanPuzzleSnapshot | null> {
    const raw = await this.settings.getValue(tujumanPuzzleSettingKey(puzzleId));
    return parseSnapshot(raw);
  }

  async getHistoryRound(): Promise<number> {
    const raw = await this.settings.getValue(TUJUMAN_HISTORY_ROUND_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  async setHistoryRound(round: number): Promise<void> {
    await this.settings.upsertMany(
      [
        {
          key: TUJUMAN_HISTORY_ROUND_KEY,
          value: String(round),
          type: 'number',
          description: 'Putaran anti-ulang Tujuman',
        },
      ],
      null,
    );
  }

  async clearHistoryRound(round: number): Promise<void> {
    await this.db.delete(tujumanHistory).where(eq(tujumanHistory.round, round));
  }

  async recordHistoryWord(wordId: string, usedOn: string, round: number): Promise<void> {
    await this.db
      .insert(tujumanHistory)
      .values({ wordId, usedOn, round })
      .onConflictDoNothing();
  }

  async getDailyAssignment(
    viewerKey: string,
    date: string,
  ): Promise<TujumanPuzzleSnapshot | null> {
    const [row] = await this.db
      .select({ snapshotJson: tujumanDailyAssignments.snapshotJson })
      .from(tujumanDailyAssignments)
      .where(
        and(
          eq(tujumanDailyAssignments.viewerKey, viewerKey),
          eq(tujumanDailyAssignments.dailyDate, date),
        ),
      )
      .limit(1);
    return parseSnapshot(row?.snapshotJson ?? null);
  }

  async findViewerDailyPlay(
    viewerKey: string,
    date: string,
  ): Promise<TujumanPuzzleSnapshot | null> {
    const [play] = await this.db
      .select({ puzzleId: tujumanPlays.puzzleId })
      .from(tujumanPlays)
      .where(
        and(
          eq(tujumanPlays.viewerKey, viewerKey),
          eq(tujumanPlays.mode, 'daily'),
          eq(tujumanPlays.dailyDate, date),
        ),
      )
      .limit(1);
    if (!play) return null;
    return this.getPuzzleSnapshot(play.puzzleId);
  }

  async discardInvalidDailyAssignment(
    viewerKey: string,
    date: string,
  ): Promise<void> {
    const plays = await this.db
      .select({ id: tujumanPlays.id })
      .from(tujumanPlays)
      .where(
        and(
          eq(tujumanPlays.viewerKey, viewerKey),
          eq(tujumanPlays.mode, 'daily'),
          eq(tujumanPlays.dailyDate, date),
        ),
      );
    const playIds = plays.map((p) => p.id);
    if (playIds.length > 0) {
      await this.db
        .delete(tujumanGuesses)
        .where(inArray(tujumanGuesses.playId, playIds));
      await this.db
        .delete(tujumanPlays)
        .where(inArray(tujumanPlays.id, playIds));
    }
    await this.db
      .delete(tujumanDailyAssignments)
      .where(
        and(
          eq(tujumanDailyAssignments.viewerKey, viewerKey),
          eq(tujumanDailyAssignments.dailyDate, date),
        ),
      );
  }

  async backfillDailyAssignment(input: {
    viewerKey: string;
    date: string;
    round: number;
    snapshot: TujumanPuzzleSnapshot;
  }): Promise<void> {
    await this.db
      .insert(tujumanDailyAssignments)
      .values({
        viewerKey: input.viewerKey,
        dailyDate: input.date,
        puzzleId: input.snapshot.puzzle_id,
        wordId: input.snapshot.word_id,
        round: input.round,
        snapshotJson: JSON.stringify(input.snapshot),
      })
      .onConflictDoNothing();
    await this.recordHistoryWord(input.snapshot.word_id, input.date, input.round);
  }

  async claimDailyAssignment(input: {
    viewerKey: string;
    date: string;
    round: number;
    snapshot: TujumanPuzzleSnapshot;
  }): Promise<'ok' | 'viewer_taken' | 'word_taken'> {
    const wordId = input.snapshot.word_id;
    return this.db.transaction(async (tx) => {
      const historyRows = await tx
        .insert(tujumanHistory)
        .values({ wordId, usedOn: input.date, round: input.round })
        .onConflictDoNothing()
        .returning({ wordId: tujumanHistory.wordId });
      if (historyRows.length === 0) return 'word_taken';

      const assignRows = await tx
        .insert(tujumanDailyAssignments)
        .values({
          viewerKey: input.viewerKey,
          dailyDate: input.date,
          puzzleId: input.snapshot.puzzle_id,
          wordId,
          round: input.round,
          snapshotJson: JSON.stringify(input.snapshot),
        })
        .onConflictDoNothing()
        .returning({ viewerKey: tujumanDailyAssignments.viewerKey });
      if (assignRows.length === 0) {
        await tx.delete(tujumanHistory).where(eq(tujumanHistory.wordId, wordId));
        return 'viewer_taken';
      }
      return 'ok';
    });
  }

  async pickDailyCandidate(
    round: number,
    date: string,
  ): Promise<TujumanPoolCandidate | null> {
    const skipped = new Set<string>();
    for (let batch = 0; batch < 4; batch++) {
      const conditions = this.eligibleWordConditions();
      conditions.push(
        notExists(
          this.db
            .select({ wordId: tujumanHistory.wordId })
            .from(tujumanHistory)
            .where(
              and(
                eq(tujumanHistory.wordId, words.id),
                eq(tujumanHistory.round, round),
              ),
            ),
        ),
        notExists(
          this.db
            .select({ wordId: tujumanDailyAssignments.wordId })
            .from(tujumanDailyAssignments)
            .where(
              and(
                eq(tujumanDailyAssignments.wordId, words.id),
                eq(tujumanDailyAssignments.dailyDate, date),
              ),
            ),
        ),
      );
      if (skipped.size > 0) {
        conditions.push(notInArray(words.id, [...skipped]));
      }

      const rows = await this.db
        .select({
          id: words.id,
          lemma: words.lemma,
          letterCount: LETTER_COUNT_SQL,
        })
        .from(words)
        .where(and(...conditions))
        .orderBy(sql`RANDOM()`)
        .limit(24);
      if (rows.length === 0) return null;
      for (const row of rows) skipped.add(row.id);
      const ready = await this.attachClues(rows);
      if (ready.length > 0) return ready[0] ?? null;
      if (rows.length < 24) return null;
    }
    return null;
  }

  private eligibleWordConditions() {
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
      sql`${LETTER_COUNT_SQL} between 4 and 8`,
      sql`instr(${words.lemma}, ' ') = 0`,
      sql`instr(${words.lemma}, ',') = 0`,
      sql`instr(${words.lemma}, '-') = 0`,
      // Letter pad A-Z: tolak apostrophe, digit, tanda lain (mis. siange').
      sql`lower(${words.lemma}) not glob '*[^a-z]*'`,
    ];
  }

  private async attachClues(
    rows: { id: string; lemma: string; letterCount: number }[],
  ): Promise<TujumanPoolCandidate[]> {
    if (rows.length === 0) return [];
    const wordIds = rows.map((r) => r.id);
    const clueRows = await this.db
      .select({
        meaningId: meanings.id,
        wordId: meanings.wordId,
        definition: meanings.definition,
        translationText: meaningTranslations.translationText,
        orderIndex: meanings.orderIndex,
        langCode: languages.code,
        isHaveDefinition: meanings.isHaveDefinition,
        isHaveTranslation: meanings.isHaveTranslation,
        meaningVerified: meanings.isVerified,
        meaningStatus: meanings.status,
      })
      .from(meanings)
      .leftJoin(
        meaningTranslations,
        and(
          eq(meaningTranslations.meaningId, meanings.id),
          isNull(meaningTranslations.deletedAt),
        ),
      )
      .leftJoin(languages, eq(languages.id, meaningTranslations.languageId))
      .where(
        and(
          inArray(meanings.wordId, wordIds),
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
          eq(meanings.isVerified, true),
        ),
      )
      .orderBy(meanings.wordId, meanings.orderIndex);

    const meaningByKey = new Map<
      string,
      ClueMeaningCandidate & { orderIndex: number }
    >();
    for (const row of clueRows) {
      const key = `${row.wordId}:${row.meaningId}`;
      let entry = meaningByKey.get(key);
      if (!entry) {
        entry = {
          translation: null,
          definition: null,
          orderIndex: row.orderIndex,
        };
        meaningByKey.set(key, entry);
      }
      if (
        row.isHaveTranslation &&
        row.langCode === 'id' &&
        row.translationText
      ) {
        entry.translation ??= row.translationText;
      }
      if (row.isHaveDefinition && row.definition !== '-') {
        entry.definition ??= row.definition;
      }
    }

    const candidatesByWord = new Map<string, ClueMeaningCandidate[]>();
    const seenMeaning = new Set<string>();
    for (const row of clueRows) {
      const key = `${row.wordId}:${row.meaningId}`;
      if (seenMeaning.has(key)) continue;
      seenMeaning.add(key);
      const meaning = meaningByKey.get(key);
      if (!meaning) continue;
      const list = candidatesByWord.get(row.wordId) ?? [];
      list.push({
        translation: meaning.translation,
        definition: meaning.definition,
      });
      candidatesByWord.set(row.wordId, list);
    }

    const allRawTexts = [...meaningByKey.values()].flatMap((entry) =>
      [entry.translation, entry.definition].filter((text): text is string => !!text),
    );
    const banned = await this.bannedClueTerms(allRawTexts);

    const out: TujumanPoolCandidate[] = [];
    for (const row of rows) {
      const candidates = candidatesByWord.get(row.id) ?? [];
      if (candidates.length === 0) continue;
      const picked = pickPrimaryAndMoreClues(
        row.lemma,
        candidates,
        (sanitized) => !clueHitsBanned(sanitized, banned),
      );
      if (!picked.primary) continue;
      out.push({
        wordId: row.id,
        lemma: row.lemma,
        letterCount: row.letterCount,
        clue: picked.primary.clue,
        clueKind: picked.primary.clue_kind,
        moreClues: picked.moreClues,
      });
    }
    return out;
  }

  private async bannedClueTerms(texts: string[]): Promise<string[]> {
    if (texts.length === 0) return [];
    const blocklist = await this.blocklist.listAllActiveWords();
    const grams = new Set<string>();
    for (const text of texts) {
      for (const gram of clueGrams(text)) grams.add(gram);
    }
    const labeled = await this.labeledLemmasIn(grams);
    return [...blocklist, ...labeled];
  }

  private async labeledLemmasIn(grams: Set<string>): Promise<string[]> {
    if (grams.size === 0) return [];
    const labelHit = or(
      ...FEED_EXCLUDED_USAGE_LABELS.map(
        (label) => sql`${words.usageLabels} LIKE ${`%"${label}"%`}`,
      ),
    );
    const list = [...grams];
    const found: string[] = [];
    for (let i = 0; i < list.length; i += CLUE_LOOKUP_CHUNK) {
      const chunk = list.slice(i, i + CLUE_LOOKUP_CHUNK);
      const rows = await this.db
        .select({ lemma: words.lemma })
        .from(words)
        .where(
          and(
            isNull(words.deletedAt),
            labelHit,
            sql`lower(${words.lemma}) in (${sql.join(
              chunk.map((gram) => sql`${gram}`),
              sql`, `,
            )})`,
          ),
        );
      for (const row of rows) found.push(row.lemma);
    }
    return found;
  }

  async listPoolCandidates(
    excludeWordIds: readonly string[],
    round: number,
  ): Promise<TujumanPoolCandidate[]> {
    const usedRows = await this.db
      .select({ wordId: tujumanHistory.wordId })
      .from(tujumanHistory)
      .where(eq(tujumanHistory.round, round));
    const used = new Set(usedRows.map((r) => r.wordId));
    for (const id of excludeWordIds) used.add(id);

    const conditions = this.eligibleWordConditions();
    if (used.size > 0) {
      conditions.push(notInArray(words.id, [...used]));
    }

    const rows = await this.db
      .select({
        id: words.id,
        lemma: words.lemma,
        letterCount: LETTER_COUNT_SQL,
      })
      .from(words)
      .where(and(...conditions));

    return this.attachClues(rows);
  }

  async findLatestInProgressPractice(
    viewerKey: string,
  ): Promise<{ puzzleId: string } | null> {
    const [row] = await this.db
      .select({ puzzleId: tujumanPlays.puzzleId })
      .from(tujumanPlays)
      .where(
        and(
          eq(tujumanPlays.viewerKey, viewerKey),
          eq(tujumanPlays.mode, 'practice'),
          eq(tujumanPlays.status, 'in_progress'),
        ),
      )
      .orderBy(desc(tujumanPlays.updatedAt))
      .limit(1);
    return row ? { puzzleId: row.puzzleId } : null;
  }

  async findPlay(puzzleId: string, viewerKey: string): Promise<TujumanPlayRecord | null> {
    const [row] = await this.db
      .select()
      .from(tujumanPlays)
      .where(
        and(
          eq(tujumanPlays.puzzleId, puzzleId),
          eq(tujumanPlays.viewerKey, viewerKey),
        ),
      )
      .limit(1);
    return row ? toPlayRecord(row) : null;
  }

  async ensurePlay(input: {
    puzzleId: string;
    viewerKey: string;
    mode: 'daily' | 'practice';
    dailyDate: string | null;
  }): Promise<TujumanPlayRecord> {
    const existing = await this.findPlay(input.puzzleId, input.viewerKey);
    if (existing) return existing;

    const id = generateId();
    const now = new Date();
    await this.db
      .insert(tujumanPlays)
      .values({
        id,
        puzzleId: input.puzzleId,
        viewerKey: input.viewerKey,
        mode: input.mode,
        dailyDate: input.dailyDate,
        remaining: 6,
        status: 'in_progress',
        guessesJson: [],
        solutionLemma: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();

    const row = await this.findPlay(input.puzzleId, input.viewerKey);
    if (!row) {
      throw new Error('tujuman play insert failed');
    }
    return row;
  }

  async guessIdExists(guessId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ guessId: tujumanGuesses.guessId })
      .from(tujumanGuesses)
      .where(eq(tujumanGuesses.guessId, guessId))
      .limit(1);
    return Boolean(row);
  }

  async findGuessInPlay(
    playId: string,
    guessId: string,
  ): Promise<TujumanGuessRow | null> {
    const [row] = await this.db
      .select({ guessesJson: tujumanPlays.guessesJson })
      .from(tujumanPlays)
      .where(eq(tujumanPlays.id, playId))
      .limit(1);
    const guesses = row?.guessesJson ?? [];
    return guesses.find((g) => g.guess_id === guessId) ?? null;
  }

  async persistGuess(input: {
    playId: string;
    guessId: string;
    remaining: number;
    status: TujumanPlayStatus;
    guesses: TujumanGuessRow[];
    solutionLemma: string | null;
  }): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .insert(tujumanGuesses)
        .values({
          guessId: input.guessId,
          playId: input.playId,
          createdAt: now,
        })
        .onConflictDoNothing();

      const [existing] = await tx
        .select({ guessId: tujumanGuesses.guessId })
        .from(tujumanGuesses)
        .where(eq(tujumanGuesses.guessId, input.guessId))
        .limit(1);
      if (!existing) return;

      const [playRow] = await tx
        .select({ guessesJson: tujumanPlays.guessesJson })
        .from(tujumanPlays)
        .where(eq(tujumanPlays.id, input.playId))
        .limit(1);
      if (playRow?.guessesJson?.some((g) => g.guess_id === input.guessId)) {
        return;
      }

      await tx
        .update(tujumanPlays)
        .set({
          remaining: input.remaining,
          status: input.status,
          guessesJson: input.guesses,
          solutionLemma: input.solutionLemma,
          updatedAt: now,
        })
        .where(eq(tujumanPlays.id, input.playId));
    });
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
    puzzleId: string;
  }): Promise<void> {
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

    const now = new Date();
    const hasPending = !!pending;
    const pendingId = pending?.id ?? null;

    await this.db
      .insert(tujumanDictMisses)
      .values({
        id: generateId(),
        normalizedLemma: input.normalizedLemma,
        hitCount: 1,
        hasPendingContribution: hasPending,
        pendingContributionId: pendingId,
        samplePuzzleId: input.puzzleId,
        firstSeenAt: now,
        lastSeenAt: now,
      })
      .onConflictDoUpdate({
        target: tujumanDictMisses.normalizedLemma,
        set: {
          hitCount: sql`${tujumanDictMisses.hitCount} + 1`,
          hasPendingContribution: hasPending,
          pendingContributionId: pendingId,
          samplePuzzleId: input.puzzleId,
          lastSeenAt: now,
        },
      });
  }
}