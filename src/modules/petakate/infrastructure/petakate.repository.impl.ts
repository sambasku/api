import { and, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  contributions,
  languages,
  meanings,
  meaningTranslations,
  petakateDictMisses,
  petakateGuesses,
  petakateHistory,
  petakatePlays,
  words,
  wordVariants,
} from '@/shared/database/drizzle/schema';
import type { PetakateGuessRow, PetakatePlayStatus } from '@/shared/database/drizzle/schema/petakate.schema';
import { feedSafeUsageLabelsSql } from '@/shared/database/drizzle/usage-label-filters';
import { generateId } from '@/shared/utils/ulid';
import { pickSanitizedClue } from '../domain/clue';
import type { PetakatePuzzleSnapshot } from '../domain/petakate-puzzle';
import { PETAKATE_HISTORY_ROUND_KEY } from '../domain/petakate-puzzle';
import type {
  LemmaLookup,
  PetakatePlayRecord,
  PetakatePoolCandidate,
  PetakateRepository,
} from '../domain/repositories/petakate.repository';
import {
  petakateDailySettingKey,
  petakatePuzzleSettingKey,
} from '../domain/petakate-puzzle';
import type { AppSettingsRepository } from '@/modules/legal/domain/repositories/app-settings.repository';

const LETTER_COUNT_SQL = sql<number>`length(replace(replace(replace(${words.lemma}, ' ', ''), ',', ''), '-', ''))`;

function parseSnapshot(raw: string | null): PetakatePuzzleSnapshot | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PetakatePuzzleSnapshot;
  } catch {
    return null;
  }
}

function toPlayRecord(
  row: typeof petakatePlays.$inferSelect,
): PetakatePlayRecord {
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

export class PetakateRepositoryImpl implements PetakateRepository {
  constructor(
    private readonly db: AppDatabase,
    private readonly settings: AppSettingsRepository,
  ) {}

  async getDailySnapshot(date: string): Promise<PetakatePuzzleSnapshot | null> {
    const raw = await this.settings.getValue(petakateDailySettingKey(date));
    return parseSnapshot(raw);
  }

  async saveDailySnapshot(
    date: string,
    snapshot: PetakatePuzzleSnapshot,
  ): Promise<void> {
    const body = JSON.stringify({ ...snapshot, date, mode: 'daily' });
    await this.settings.setIfAbsent(petakateDailySettingKey(date), body, {
      type: 'string',
      description: `Petakate harian ${date}`,
    });
    await this.settings.setIfAbsent(petakatePuzzleSettingKey(snapshot.puzzle_id), body, {
      type: 'string',
      description: `Petakate puzzle ${snapshot.puzzle_id}`,
    });
  }

  async savePuzzleSnapshot(snapshot: PetakatePuzzleSnapshot): Promise<void> {
    const body = JSON.stringify(snapshot);
    await this.settings.setIfAbsent(
      petakatePuzzleSettingKey(snapshot.puzzle_id),
      body,
      {
        type: 'string',
        description: `Petakate puzzle ${snapshot.puzzle_id}`,
      },
    );
  }

  async getPuzzleSnapshot(puzzleId: string): Promise<PetakatePuzzleSnapshot | null> {
    const raw = await this.settings.getValue(petakatePuzzleSettingKey(puzzleId));
    return parseSnapshot(raw);
  }

  async getHistoryRound(): Promise<number> {
    const raw = await this.settings.getValue(PETAKATE_HISTORY_ROUND_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  async setHistoryRound(round: number): Promise<void> {
    await this.settings.upsertMany(
      [
        {
          key: PETAKATE_HISTORY_ROUND_KEY,
          value: String(round),
          type: 'number',
          description: 'Putaran anti-ulang Petakate',
        },
      ],
      null,
    );
  }

  async clearHistoryRound(round: number): Promise<void> {
    await this.db.delete(petakateHistory).where(eq(petakateHistory.round, round));
  }

  async recordHistoryWord(wordId: string, usedOn: string, round: number): Promise<void> {
    await this.db
      .insert(petakateHistory)
      .values({ wordId, usedOn, round })
      .onConflictDoNothing();
  }

  async listPoolCandidates(
    excludeWordIds: readonly string[],
    round: number,
  ): Promise<PetakatePoolCandidate[]> {
    const usedRows = await this.db
      .select({ wordId: petakateHistory.wordId })
      .from(petakateHistory)
      .where(eq(petakateHistory.round, round));
    const used = new Set(usedRows.map((r) => r.wordId));
    for (const id of excludeWordIds) used.add(id);

    const conditions = [
      eq(words.status, 'published'),
      eq(words.isVerified, true),
      eq(words.wordType, 'word'),
      eq(words.lemmaAllowsComma, false),
      isNull(words.deletedAt),
      feedSafeUsageLabelsSql(),
      sql`${LETTER_COUNT_SQL} between 4 and 8`,
      sql`instr(${words.lemma}, ' ') = 0`,
      sql`instr(${words.lemma}, ',') = 0`,
      sql`instr(${words.lemma}, '-') = 0`,
    ];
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

    if (rows.length === 0) return [];

    const wordIds = rows.map((r) => r.id);
    const clueRows = await this.db
      .select({
        wordId: meanings.wordId,
        definition: meanings.definition,
        translationText: meaningTranslations.translationText,
        orderIndex: meanings.orderIndex,
        langCode: languages.code,
        isHaveDefinition: meanings.isHaveDefinition,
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

    const clueByWord = new Map<
      string,
      { translation: string | null; definition: string | null }
    >();
    for (const id of wordIds) {
      clueByWord.set(id, { translation: null, definition: null });
    }
    for (const row of clueRows) {
      const entry = clueByWord.get(row.wordId);
      if (!entry) continue;
      if (!entry.translation && row.langCode === 'id' && row.translationText) {
        entry.translation = row.translationText;
      }
      if (!entry.definition && row.isHaveDefinition && row.definition !== '-') {
        entry.definition = row.definition;
      }
    }

    const out: PetakatePoolCandidate[] = [];
    for (const row of rows) {
      const clues = clueByWord.get(row.id);
      if (!clues) continue;
      const picked = pickSanitizedClue(row.lemma, clues.translation, clues.definition);
      if (!picked) continue;
      out.push({
        wordId: row.id,
        lemma: row.lemma,
        letterCount: row.letterCount,
        clue: picked.clue,
        clueKind: picked.clue_kind,
      });
    }
    return out;
  }

  async findPlay(puzzleId: string, viewerKey: string): Promise<PetakatePlayRecord | null> {
    const [row] = await this.db
      .select()
      .from(petakatePlays)
      .where(
        and(
          eq(petakatePlays.puzzleId, puzzleId),
          eq(petakatePlays.viewerKey, viewerKey),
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
  }): Promise<PetakatePlayRecord> {
    const existing = await this.findPlay(input.puzzleId, input.viewerKey);
    if (existing) return existing;

    const id = generateId();
    const now = new Date();
    await this.db
      .insert(petakatePlays)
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
      throw new Error('petakate play insert failed');
    }
    return row;
  }

  async guessIdExists(guessId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ guessId: petakateGuesses.guessId })
      .from(petakateGuesses)
      .where(eq(petakateGuesses.guessId, guessId))
      .limit(1);
    return Boolean(row);
  }

  async findGuessInPlay(
    playId: string,
    guessId: string,
  ): Promise<PetakateGuessRow | null> {
    const [row] = await this.db
      .select({ guessesJson: petakatePlays.guessesJson })
      .from(petakatePlays)
      .where(eq(petakatePlays.id, playId))
      .limit(1);
    const guesses = row?.guessesJson ?? [];
    return guesses.find((g) => g.guess_id === guessId) ?? null;
  }

  async persistGuess(input: {
    playId: string;
    guessId: string;
    remaining: number;
    status: PetakatePlayStatus;
    guesses: PetakateGuessRow[];
    solutionLemma: string | null;
  }): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .insert(petakateGuesses)
        .values({
          guessId: input.guessId,
          playId: input.playId,
          createdAt: now,
        })
        .onConflictDoNothing();

      const [existing] = await tx
        .select({ guessId: petakateGuesses.guessId })
        .from(petakateGuesses)
        .where(eq(petakateGuesses.guessId, input.guessId))
        .limit(1);
      if (!existing) return;

      const [playRow] = await tx
        .select({ guessesJson: petakatePlays.guessesJson })
        .from(petakatePlays)
        .where(eq(petakatePlays.id, input.playId))
        .limit(1);
      if (playRow?.guessesJson?.some((g) => g.guess_id === input.guessId)) {
        return;
      }

      await tx
        .update(petakatePlays)
        .set({
          remaining: input.remaining,
          status: input.status,
          guessesJson: input.guesses,
          solutionLemma: input.solutionLemma,
          updatedAt: now,
        })
        .where(eq(petakatePlays.id, input.playId));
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
      .insert(petakateDictMisses)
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
        target: petakateDictMisses.normalizedLemma,
        set: {
          hitCount: sql`${petakateDictMisses.hitCount} + 1`,
          hasPendingContribution: hasPending,
          pendingContributionId: pendingId,
          samplePuzzleId: input.puzzleId,
          lastSeenAt: now,
        },
      });
  }
}