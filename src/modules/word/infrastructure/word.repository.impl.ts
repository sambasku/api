import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  like,
  lt,
  ne,
  or,
  sql,
  type AnyColumn,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { ilikeCompat } from '@/shared/database/drizzle/ilike-compat';
import { isForeignKeyViolation, isUniqueViolation, isUniqueViolationOn } from '@/shared/database/drizzle/sqlite-errors';
import {
  categories,
  contentLinks,
  contributions,
  dialects,
  examples,
  karyaExcerpts,
  karyaLemmaLinks,
  karyas,
  languages,
  lexicalRelations,
  meanings,
  meaningTranslations,
  meaningVoteCounts,
  pronunciations,
  users,
  wordCategories,
  wordClasses,
  wordGroupMembers,
  wordGroups,
  wordImages,
  wordAudios,
  wordVariants,
  words,
  wordImportSessions,
  KARYA_EXCERPT_LEMMA_LINK_RIGHTS,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  wordReferenceEligibleSql,
  wordTrustedSql,
} from '@/modules/content-link/domain/word-reference-eligible';
import type { WordSearchIndex } from '../domain/ports/word-search-index';
import {
  publicAccountDisplayName,
  publicAccountName,
} from '@/shared/constants/deleted-account';
import { highestUserRoleSql } from '@/shared/database/highest-user-role-sql';
import { ConflictError, ValidationError } from '@/shared/errors/app-error';
import { wordImageIsAutoVerified } from '../domain/word-image-provider';
import { mapDuplicateMeaningIndexes, meaningDeduplicationFingerprint, meaningDedupeKey } from '../application/utils/meaning-deduplication';
import { normalizeLemma } from '../application/utils/normalize-lemma';
import { throwDuplicateMeaningConflict } from '../application/utils/throw-duplicate-meaning-conflict';
import {
  publicCategoryExistsSql,
  publicMediaEnrichmentSql,
  resolvePublicCategoryFilter,
} from '../application/utils/public-word-filters';
import { publishOrMergeMeaningsInTx } from './publish-or-merge-meanings';
import { mergeDuplicateWordsInTx, mergeWordEntriesInTx } from './merge-duplicate-words';
import type { MergeWordEntriesOptions } from '../application/utils/merge-word-entries-options';
import {
  applyCommaSplitLemmaInTx,
  applyCommaSplitTranslationInTx,
  listCommaSplitCandidatesInDb,
} from './split-comma-words';
import type { ChildStatus, LatestWordSummary, Word, WordDetail, WordStatus, WordSummary } from '../domain/entities/word.entity';
import type { MeaningMedia } from '../domain/entities/meaning.entity';
import type {
  CommaSplitCandidates,
  CursorPage,
  DuplicateWordGroup,
  DuplicateWordItem,
  ExampleMedia,
  InlineCreatedWordSummary,
  LemmaSplitMeaningOverride,
  LemmaSplitResult,
  ListAtoZParams,
  ListLatestParams,
  MissingReferences,
  PublishedDuplicateMeaning,
  PronunciationMedia,
  ReferenceCheck,
  ResolvedInlineRelation,
  SaveWithInlineResult,
  SearchParams,
  WordAudioMedia,
  WordAuditSnapshot,
  WordImageMedia,
  WordRepository,
  WordToSave,
} from '../domain/repositories/word.repository';
import { encodeLatestCursor, encodeListCursor } from '../domain/repositories/word.repository';
import type { CreateWordRelatedDto } from '../application/dto/create-word.dto';
import { generateId } from '@/shared/utils/ulid';
import type { UsageLabel } from '@/shared/constants/usage-labels';
import type { ImageContentWarning } from '@/shared/constants/image-content-warnings';
import type { WordImageAttribution } from '@/shared/constants/word-image-attribution';
import {
  browseSafeUsageLabelsSql,
  feedSafeUsageLabelsSql,
} from '@/shared/database/drizzle/usage-label-filters';
import {
  toContentWarnings,
  toExample,
  toPronunciation,
  toUsageLabels,
  toWord,
  toWordAudio,
  toWordImage,
} from './word-row-mappers';
import {
  buildWordSearchFtsMatch,
  childStatusOf,
  contributionStatusOf,
  escapeLike,
  mapMediaViolation,
  resolveWordSearchMatch,
  verificationCols,
  wordSearchFtsEligible,
  type Tx,
} from './word-repo-helpers';

// PRD relasi-lemma: alias self-join kelompok makna (findDetailById) -
// cari kelompok lain milik kata ini tanpa query tambahan.
const wgmSelf = alias(wordGroupMembers, 'wgm_self');
const wgmOther = alias(wordGroupMembers, 'wgm_other');
const wgmWord = alias(words, 'wgm_word');
export class WordRepositoryImpl implements WordRepository {
  constructor(
    private readonly db: AppDatabase,
    private readonly searchIndex?: WordSearchIndex,
  ) {}

  async saveWithRelations(word: WordToSave, actorId: string): Promise<Word> {
    try {
      return await this.db.transaction(async (tx) => {
        const [wordRow] = await tx
          .insert(words)
          .values({
            languageId: word.languageId,
            lemma: normalizeLemma(word.lemma),
            lemmaAllowsComma: word.lemmaAllowsComma ?? false,
            notes: word.notes ?? null,
            wordType: word.wordType,
            usageLabels: word.usageLabels ?? [],
            status: word.status,
            isVerified: word.isVerified,
            isCorrected: word.isCorrected ?? false,
            createdBy: actorId,
            importSessionId: word.importSessionId ?? null,
            ...verificationCols(word.isVerified, actorId),
          })
          .returning();
        const wordId = wordRow.id;

        await this.insertChildren(tx, wordId, word, actorId);

        // Catat kontribusi (Section 22 - approval gate): status antrean
        // turunan dari status entity; baris contribution_reviews dibuat
        // saat verifikator mengambil keputusan (modul contribution)
        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'word',
          entityId: wordId,
          action: 'create',
          status: contributionStatusOf(word.status, word.isVerified),
          ...(word.searchMissId ? { searchMissId: word.searchMissId } : {}),
          ...(word.guestDisplayName?.trim()
            ? { guestDisplayName: word.guestDisplayName.trim() }
            : {}),
        });

        return toWord(wordRow);
      });
    } catch (err) {
      // Race FK: id valid saat pre-check, tapi terhapus sebelum transaksi
      // jalan - petakan ke VALIDATION_ERROR, jangan bocor jadi 500
      if (isForeignKeyViolation(err)) {
        throw new ValidationError([
          { field: '', message: 'Referensi data tidak valid (data terkait mungkin sudah dihapus)' },
        ]);
      }
      if (isUniqueViolationOn(err, 'meanings_word_dedupe_key')) {
        throw new ConflictError(
          'DUPLICATE_MEANING',
          'Kata dan makna ini sudah ada di kamus. Pilih dukunganmu agar tercatat di riwayat perubahan.',
        );
      }
      // Duplikat unik (kategori sama 2×, terjemahan identik, file gambar
      // sudah dipakai kata lain) → juga 400, bukan 500
      if (isUniqueViolation(err)) {
        throw new ValidationError([
          { field: '', message: 'Data duplikat - kategori/terjemahan/gambar yang sama sudah dipakai' },
        ]);
      }
      throw err;
    }
  }

  /**
   * 04-api-sinonim-inline.md - induk + N kata inline dalam SATU transaksi:
   * 1) induk + anak2 + id makna induk utk provenance; 2) tiap kata inline
   * + makna hasil resolusi (kelola inherited_from_meaning_id); 3) relasi
   * lexical (source=induk, target=inline); 4) contributions satu per entitas.
   */
  async saveWithInlineRelations(
    word: WordToSave,
    actorId: string,
    related: ResolvedInlineRelation[],
  ): Promise<SaveWithInlineResult> {
    try {
      return await this.db.transaction(async (tx) => {
        // 1) INDUK + children; kumpulkan id makna induk (index = posisi array)
        const [wordRow] = await tx
          .insert(words)
          .values({
            languageId: word.languageId,
            lemma: normalizeLemma(word.lemma),
            lemmaAllowsComma: word.lemmaAllowsComma ?? false,
            notes: word.notes ?? null,
            wordType: word.wordType,
            usageLabels: word.usageLabels ?? [],
            status: word.status,
            isVerified: word.isVerified,
            isCorrected: word.isCorrected ?? false,
            createdBy: actorId,
            ...verificationCols(word.isVerified, actorId),
          })
          .returning();
        const wordId = wordRow.id;

        const parentMeaningIds: string[] = [];
        await this.insertChildren(tx, wordId, word, actorId, { meaningIdsOut: parentMeaningIds });
        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'word',
          entityId: wordId,
          action: 'create',
          status: contributionStatusOf(word.status, word.isVerified),
          ...(word.searchMissId ? { searchMissId: word.searchMissId } : {}),
          ...(word.guestDisplayName?.trim()
            ? { guestDisplayName: word.guestDisplayName.trim() }
            : {}),
        });

        // 2) tiap kata inline
        const inlineCreatedWords: InlineCreatedWordSummary[] = [];
        for (const rel of related) {
          const [inlineRow] = await tx
            .insert(words)
            .values({
              languageId: word.languageId,
              lemma: normalizeLemma(rel.inlineWord.lemma),
              notes: rel.inlineWord.notes ?? null,
              wordType: rel.inlineWord.wordType,
              usageLabels: rel.inlineWord.usageLabels ?? [],
              status: rel.inlineWord.status,
              isVerified: rel.inlineWord.isVerified,
              isCorrected: rel.inlineWord.isCorrected ?? false,
              createdBy: actorId,
              ...verificationCols(rel.inlineWord.isVerified, actorId),
            })
            .returning();
          const inlineId = inlineRow.id;

          // provenan: index makna inline → id makna INDUK (self-FK meanings).
          // Override TIDAK masuk map → kolom NULL (makna sudah mandiri).
          const inheritedByIdx: Record<number, string> = {};
          for (const [inlineIdx, parentIdx] of Object.entries(rel.inheritedFrom ?? {})) {
            const parentId = parentMeaningIds[parentIdx];
            if (parentId) inheritedByIdx[Number(inlineIdx)] = parentId;
          }
          await this.insertChildren(tx, inlineId, rel.inlineWord, actorId, {
            inheritedFrom: inheritedByIdx,
          });

          // 3) relasi: source = induk → target = inline. Status relasi
          // ikut status kata inline (PRD relasi-lemma: pending tidak tayang).
          await tx.insert(lexicalRelations).values({
            sourceWordId: wordId,
            targetWordId: inlineId,
            relationType: rel.relationType,
            status: rel.inlineWord.status === 'published' ? 'published' : 'pending_review',
            isVerified: rel.inlineWord.isVerified,
            createdBy: actorId,
          });

          // 4) contributions per entitas inline
          await tx.insert(contributions).values({
            userId: actorId,
            entityType: 'word',
            entityId: inlineId,
            action: 'create',
            status: contributionStatusOf(rel.inlineWord.status, rel.inlineWord.isVerified),
          });

          inlineCreatedWords.push({
            id: inlineId,
            lemma: inlineRow.lemma,
            relationType: rel.relationType,
            wordType: inlineRow.wordType as Word['wordType'],
            status: inlineRow.status as WordStatus,
            isVerified: inlineRow.isVerified,
            meaningsCount: rel.inlineWord.meanings.length,
            inheritedMeaningsCount: rel.inheritedMeaningsCount,
            overriddenMeaningsCount: rel.overriddenMeaningsCount,
          });
        }

        return { word: toWord(wordRow), inlineCreatedWords };
      });
    } catch (err) {
      // Race FK / duplikat unik - petakan ke 400, jangan bocor jadi 500
      if (isForeignKeyViolation(err)) {
        throw new ValidationError([
          { field: '', message: 'Referensi data tidak valid (data terkait mungkin sudah dihapus)' },
        ]);
      }
      if (isUniqueViolation(err)) {
        throw new ValidationError([
          { field: '', message: 'Data duplikat - kategori/terjemahan/gambar yang sama sudah dipakai' },
        ]);
      }
      throw err;
    }
  }

  async findDuplicate(
    languageId: string,
    lemma: string,
    excludeWordId?: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: words.id })
      .from(words)
      .where(
        and(
          eq(words.languageId, languageId),
          sql`lower(${words.lemma}) = lower(${lemma.trim()})`,
          isNull(words.deletedAt),
          // 05-api-edit-kata.md: edit mengabaikan dirinya sendiri
          ...(excludeWordId ? [ne(words.id, excludeWordId)] : []),
        ),
      )
      .limit(1);
    return !!row;
  }

  async findMeaningByDedupeKey(
    wordId: string,
    dedupeKey: string,
  ): Promise<PublishedDuplicateMeaning | null> {
    const [row] = await this.db
      .select({
        wordId: words.id,
        meaningId: meanings.id,
        lemma: words.lemma,
        definition: meanings.definition,
        translationText: meaningTranslations.translationText,
      })
      .from(meanings)
      .innerJoin(words, eq(words.id, meanings.wordId))
      .leftJoin(
        meaningTranslations,
        and(eq(meaningTranslations.meaningId, meanings.id), isNull(meaningTranslations.deletedAt)),
      )
      .where(
        and(
          eq(meanings.wordId, wordId),
          eq(meanings.dedupeKey, dedupeKey),
          isNull(meanings.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    return {
      wordId: row.wordId,
      meaningId: row.meaningId,
      lemma: row.lemma,
      definition: row.definition,
      translationText: row.translationText ?? '',
    };
  }

  async findPublishedDuplicateMeaning(params: {
    languageId: string;
    lemma: string;
    definition: string;
    translationText: string;
    wordClassId?: string | null;
    translations?: { languageId: string; translationText: string }[];
  }): Promise<PublishedDuplicateMeaning | null> {
    const wantTranslations =
      params.translations ??
      (params.translationText
        ? [{ languageId: '', translationText: params.translationText }]
        : []);
    const want = meaningDeduplicationFingerprint({
      definition: params.definition,
      translations: wantTranslations,
      wordClassId: params.wordClassId ?? null,
    });

    const rows = await this.db
      .select({
        wordId: words.id,
        lemma: words.lemma,
        meaningId: meanings.id,
        definition: meanings.definition,
        wordClassId: meanings.wordClassId,
      })
      .from(words)
      .innerJoin(meanings, eq(meanings.wordId, words.id))
      .where(
        and(
          eq(words.languageId, params.languageId),
          sql`lower(${words.lemma}) = lower(${params.lemma.trim()})`,
          eq(words.status, 'published'),
          isNull(words.deletedAt),
          eq(meanings.status, 'published'),
          isNull(meanings.deletedAt),
        ),
      );

    if (rows.length === 0) return null;

    const ids = rows.map((row) => row.meaningId);
    const translationRows = await this.db
      .select({
        meaningId: meaningTranslations.meaningId,
        languageId: meaningTranslations.languageId,
        translationText: meaningTranslations.translationText,
      })
      .from(meaningTranslations)
      .where(
        and(inArray(meaningTranslations.meaningId, ids), isNull(meaningTranslations.deletedAt)),
      );
    const trByMeaning = new Map<string, { languageId: string; translationText: string }[]>();
    for (const t of translationRows) {
      const list = trByMeaning.get(t.meaningId) ?? [];
      list.push({ languageId: t.languageId, translationText: t.translationText });
      trByMeaning.set(t.meaningId, list);
    }

    for (const row of rows) {
      const translations = trByMeaning.get(row.meaningId) ?? [];
      const fp = meaningDeduplicationFingerprint({
        definition: row.definition,
        translations,
        wordClassId: row.wordClassId,
      });
      if (fp !== want) continue;
      const idGloss =
        translations.find((t) => t.translationText)?.translationText ?? params.translationText;
      return {
        wordId: row.wordId,
        meaningId: row.meaningId,
        lemma: row.lemma,
        definition: row.definition,
        translationText: idGloss,
      };
    }
    return null;
  }

  async findLanguageIdByCode(code: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: languages.id })
      .from(languages)
      .where(and(eq(languages.code, code), isNull(languages.deletedAt)))
      .limit(1);
    return row?.id ?? null;
  }

  async findPublishedMeaningForDuplicateConfirm(
    wordId: string,
    meaningId: string,
  ): Promise<{
    wordId: string;
    meaningId: string;
    lemma: string;
    definition: string;
    translationText: string | null;
  } | null> {
    const [row] = await this.db
      .select({
        wordId: words.id,
        meaningId: meanings.id,
        lemma: words.lemma,
        definition: meanings.definition,
      })
      .from(meanings)
      .innerJoin(words, eq(words.id, meanings.wordId))
      .where(
        and(
          eq(meanings.id, meaningId),
          eq(meanings.wordId, wordId),
          eq(meanings.status, 'published'),
          isNull(meanings.deletedAt),
          eq(words.status, 'published'),
          isNull(words.deletedAt),
        ),
      )
      .limit(1);

    if (!row) return null;

    const [idTr] = await this.db
      .select({ translationText: meaningTranslations.translationText })
      .from(meaningTranslations)
      .innerJoin(languages, eq(languages.id, meaningTranslations.languageId))
      .where(
        and(
          eq(meaningTranslations.meaningId, meaningId),
          eq(languages.code, 'id'),
          isNull(meaningTranslations.deletedAt),
        ),
      )
      .limit(1);

    return {
      wordId: row.wordId,
      meaningId: row.meaningId,
      lemma: row.lemma,
      definition: row.definition,
      translationText: idTr?.translationText ?? null,
    };
  }

  async findActiveByLemma(
    languageId: string,
    lemma: string,
  ): Promise<{ id: string; status: WordStatus } | null> {
    const [row] = await this.db
      .select({ id: words.id, status: words.status })
      .from(words)
      .where(
        and(
          eq(words.languageId, languageId),
          sql`lower(${words.lemma}) = lower(${lemma.trim()})`,
          isNull(words.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    return { id: row.id, status: row.status as WordStatus };
  }

  async listMeaningKeys(wordId: string): Promise<
    {
      definition: string;
      translation: string;
      isHaveDefinition: boolean;
      isHaveTranslation: boolean;
      wordClassId: string | null;
    }[]
  > {
    const rows = await this.db
      .select({
        meaningId: meanings.id,
        definition: meanings.definition,
        isHaveDefinition: meanings.isHaveDefinition,
        isHaveTranslation: meanings.isHaveTranslation,
        wordClassId: meanings.wordClassId,
        translation: meaningTranslations.translationText,
      })
      .from(meanings)
      .leftJoin(
        meaningTranslations,
        and(eq(meaningTranslations.meaningId, meanings.id), isNull(meaningTranslations.deletedAt)),
      )
      .where(and(eq(meanings.wordId, wordId), isNull(meanings.deletedAt)));
    const byMeaning = new Map<
      string,
      {
        definition: string;
        translation: string;
        isHaveDefinition: boolean;
        isHaveTranslation: boolean;
        wordClassId: string | null;
      }
    >();
    for (const row of rows) {
      const prev = byMeaning.get(row.meaningId);
      const translation = (row.translation ?? '').trim();
      if (!prev) {
        byMeaning.set(row.meaningId, {
          definition: row.definition,
          translation,
          isHaveDefinition: row.isHaveDefinition,
          isHaveTranslation: row.isHaveTranslation,
          wordClassId: row.wordClassId,
        });
      } else if (translation && !prev.translation) {
        prev.translation = translation;
      }
    }
    return [...byMeaning.values()];
  }

  async findLinkedMeanings(wordId: string): Promise<WordDetail['meanings']> {
    const rows = await this.db
      .select({
        meaning: meanings,
        sourceLemma: words.lemma,
        translationLanguageId: meaningTranslations.languageId,
        translationText: meaningTranslations.translationText,
        translationType: meaningTranslations.translationType,
        translationAllowsComma: meaningTranslations.translationAllowsComma,
        wcId: wordClasses.id,
        wcCode: wordClasses.code,
        wcName: wordClasses.name,
        wcAlias: wordClasses.alias,
        wcDescription: wordClasses.description,
        wcParentId: wordClasses.parentId,
      })
      .from(meanings)
      .innerJoin(words, eq(words.id, meanings.wordId))
      .leftJoin(
        meaningTranslations,
        and(eq(meaningTranslations.meaningId, meanings.id), isNull(meaningTranslations.deletedAt)),
      )
      .leftJoin(
        wordClasses,
        and(eq(wordClasses.id, meanings.wordClassId), isNull(wordClasses.deletedAt)),
      )
      .where(
        and(
          isNull(meanings.deletedAt),
          isNull(words.deletedAt),
          ne(words.id, wordId),
          sql`${meanings.wordId} IN (
            SELECT lr.target_word_id FROM lexical_relations lr
            WHERE lr.source_word_id = ${wordId} AND lr.deleted_at IS NULL
            UNION
            SELECT lr.source_word_id FROM lexical_relations lr
            WHERE lr.target_word_id = ${wordId} AND lr.deleted_at IS NULL
            UNION
            SELECT other.word_id FROM word_group_members self
            INNER JOIN word_group_members other
              ON other.group_id = self.group_id
             AND other.word_id <> self.word_id
             AND other.deleted_at IS NULL
            WHERE self.word_id = ${wordId} AND self.deleted_at IS NULL
          )`,
        ),
      )
      .orderBy(asc(words.lemma), asc(meanings.orderIndex));

    const byId = new Map<string, WordDetail['meanings'][number]>();
    for (const row of rows) {
      const m = row.meaning;
      let detail = byId.get(m.id);
      if (!detail) {
        detail = {
          id: m.id,
          wordId: m.wordId,
          wordClass: row.wcId
            ? {
                id: row.wcId,
                code: row.wcCode ?? '',
                name: row.wcName ?? '',
                alias: row.wcAlias,
                description: row.wcDescription,
                parentId: row.wcParentId,
              }
            : null,
          inheritedFromMeaningId: m.inheritedFromMeaningId,
          definition: m.definition,
          isHaveDefinition: m.isHaveDefinition,
          isHaveTranslation: m.isHaveTranslation,
          meaningSource: (m.meaningSource as 'manual' | 'kbbi' | 'kbbi_edited') ?? 'manual',
          orderIndex: m.orderIndex,
          notes: m.notes,
          isVerified: m.isVerified === true,
          needsReview: m.needsReview === true,
          verifiedAt: m.isVerified && m.verifiedAt ? m.verifiedAt : null,
          creator: null,
          verifier: null,
          translations: [],
          examples: [],
          sourceLemma: row.sourceLemma,
        };
        byId.set(m.id, detail);
      }
      if (row.translationText && row.translationLanguageId && row.translationType) {
        detail.translations.push({
          languageId: row.translationLanguageId,
          translationText: row.translationText,
          translationType: row.translationType,
          translationAllowsComma: row.translationAllowsComma ?? false,
        });
      }
    }
    return [...byId.values()];
  }

  async findDetailById(
    id: string,
    opts?: {
      includeAllStatuses?: boolean;
      includeDeleted?: boolean;
      statuses?: WordStatus[];
    },
  ): Promise<WordDetail | null> {
    return this.loadDetail({ kind: 'id', id }, opts);
  }

  /** URL publik /words/<lemma> - resolusi lemma + detail dalam SATU round-trip.
   *  Sebelumnya use-case memanggil findPublishedIdByLemma lalu findDetailById
   *  = 4 round-trip Turso; sekarang word+meanings di-batch (1) + children (1). */
  async findPublishedDetailByLemma(
    lemma: string,
    opts?: { statuses?: WordStatus[] },
  ): Promise<WordDetail | null> {
    return this.loadDetail({ kind: 'lemma', lemma }, opts);
  }

  private async loadDetail(
    key: { kind: 'id'; id: string } | { kind: 'lemma'; lemma: string },
    opts?: {
      includeAllStatuses?: boolean;
      includeDeleted?: boolean;
      statuses?: WordStatus[];
    },
  ): Promise<WordDetail | null> {
    const includeAll = opts?.includeAllStatuses === true;
    const includeDeleted = opts?.includeDeleted === true;
    const statuses = opts?.statuses?.length ? opts.statuses : undefined;
    // Verifikator: anak ikut status yang sama (published | pending_review).
    // Publik: status published saja. Filter makna verified-only ada di
    // use-case (docs/produk/tayang-belum-verifikasi.md + periksa-kata.md).
    // Admin includeAll: tanpa filter status anak.
    const childStatusFilter = includeAll
      ? undefined
      : statuses
        ? inArray(meanings.status, statuses as ChildStatus[])
        : eq(meanings.status, 'published');
    // ponytail: jangan ikat ke typeof meanings.status - tableName literal
    // (examples/pronunciations/…) beda → TS2345. Kolom status+isVerified
    // cukup via AnyColumn.
    const childRowStatusFilter = (table: {
      status: AnyColumn;
      isVerified: AnyColumn;
    }) =>
      includeAll
        ? undefined
        : statuses
          ? inArray(table.status, statuses as ChildStatus[])
          : eq(table.status, 'published');
    const lemmaWordPickSql = statuses
      ? sql`(SELECT w2.id FROM words w2 WHERE lower(w2.lemma) = lower(${key.kind === 'lemma' ? key.lemma.trim() : ''}) AND w2.status IN (${sql.join(
          statuses.map((s) => sql`${s}`),
          sql`, `,
        )}) AND w2.deleted_at IS NULL ORDER BY w2.is_verified DESC, w2.created_at LIMIT 1)`
      : sql`(SELECT w2.id FROM words w2 WHERE lower(w2.lemma) = lower(${key.kind === 'lemma' ? key.lemma.trim() : ''}) AND w2.status = 'published' AND w2.deleted_at IS NULL ORDER BY w2.is_verified DESC, w2.created_at LIMIT 1)`;
    const wordStatusWhere = statuses
      ? inArray(words.status, statuses)
      : eq(words.status, 'published');
    const verifierUsers = alias(users, 'word_verifier');
    const creatorUsers = alias(users, 'word_creator');
    const isLemma = key.kind === 'lemma';
    const wordQuery = this.db
      .select({
        word: words,
        verifierUsername: verifierUsers.username,
        verifierDisplayName: verifierUsers.displayName,
        verifierRole: sql<string | null>`(SELECT ur.role FROM user_roles ur WHERE ur.user_id = ${verifierUsers.id} ORDER BY CASE ur.role WHEN 'root' THEN 5 WHEN 'admin' THEN 4 WHEN 'reviewer' THEN 3 WHEN 'editor' THEN 2 ELSE 1 END DESC LIMIT 1)`,
        verifierDeletedAt: verifierUsers.deletedAt,
        creatorUsername: creatorUsers.username,
        creatorDisplayName: creatorUsers.displayName,
        creatorRole: sql<string | null>`(SELECT ur.role FROM user_roles ur WHERE ur.user_id = ${creatorUsers.id} ORDER BY CASE ur.role WHEN 'root' THEN 5 WHEN 'admin' THEN 4 WHEN 'reviewer' THEN 3 WHEN 'editor' THEN 2 ELSE 1 END DESC LIMIT 1)`,
        creatorDeletedAt: creatorUsers.deletedAt,
        sessionSupportName: wordImportSessions.supportName,
        sessionSupportType: wordImportSessions.supportType,
        sessionSupportAddress: wordImportSessions.supportAddress,
        sessionSupportTitle: wordImportSessions.supportTitle,
        sessionSupportDesc: wordImportSessions.supportDesc,
      })
      .from(words)
      .leftJoin(verifierUsers, eq(words.verifiedBy, verifierUsers.id))
      .leftJoin(creatorUsers, eq(words.createdBy, creatorUsers.id))
      .leftJoin(
        wordImportSessions,
        eq(words.importSessionId, wordImportSessions.id),
      )
      .where(
        isLemma
          ? and(
              sql`lower(${words.lemma}) = lower(${key.lemma.trim()})`,
              wordStatusWhere,
              isNull(words.deletedAt),
            )
          : includeAll
            ? and(eq(words.id, key.id), includeDeleted ? undefined : isNull(words.deletedAt))
            : and(eq(words.id, key.id), wordStatusWhere, isNull(words.deletedAt)),
      )
      // Homonim (mode lemma): verified dulu, lalu terlama.
      // id-mode selalu <=1 baris (PK), jadi order ini sisa sort 1 baris - murah.
      .orderBy(desc(words.isVerified), words.createdAt)
      .limit(1);

    const meaningQuery = this.db
      .select()
      .from(meanings)
      .where(
        and(
          // Correlated subquery lemma-mode supaya TIDAK perlu id word dulu
          // (hemat round-trip); id-mode langsung literal id.
          sql`${meanings.wordId} = ${isLemma ? lemmaWordPickSql : key.id}`,
          isNull(meanings.deletedAt),
          childStatusFilter,
        ),
      )
      .orderBy(meanings.orderIndex);

    // word + meanings = 1 HTTP request (db.batch = 1 subrequest Hrana).
    const mainResults = (await this.db.batch([wordQuery, meaningQuery] as never)) as unknown as [
      Record<string, unknown>[],
      (typeof meanings.$inferSelect)[],
    ];
    const joined = mainResults[0][0] as
      | {
          word: typeof words.$inferSelect;
          verifierUsername: string | null;
          verifierDisplayName: string | null;
          verifierRole: string | null;
          verifierDeletedAt: Date | null;
          creatorUsername: string | null;
          creatorDisplayName: string | null;
          creatorRole: string | null;
          creatorDeletedAt: Date | null;
          sessionSupportName: string | null;
          sessionSupportType: string | null;
          sessionSupportAddress: string | null;
          sessionSupportTitle: string | null;
          sessionSupportDesc: string | null;
        }
      | undefined;
    if (!joined) return null;
    const wordRow = joined.word as typeof words.$inferSelect;
    const meaningRows = mainResults[1];

    const wordClassIds = [...new Set(meaningRows.map((m) => m.wordClassId).filter((x): x is string => !!x))];
    const meaningIds = meaningRows.map((m) => m.id);
    const meaningCreatorIds = [
      ...new Set(meaningRows.map((m) => m.createdBy).filter((x): x is string => !!x)),
    ];
    const meaningVerifierIds = [
      ...new Set(meaningRows.map((m) => m.verifiedBy).filter((x): x is string => !!x)),
    ];
    const meaningPersonIds = [...new Set([...meaningCreatorIds, ...meaningVerifierIds])];

    // Child SELECTs independen setelah meanings → 1 batch (hemat subrequest Workers).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const batchQueries: any[] = [];
    const batchKeys: string[] = [];

    if (wordClassIds.length > 0) {
      batchKeys.push('wc');
      batchQueries.push(this.db.select().from(wordClasses).where(inArray(wordClasses.id, wordClassIds)));
    }
    if (meaningPersonIds.length > 0) {
      batchKeys.push('meaningPeople');
      batchQueries.push(
        this.db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
            deletedAt: users.deletedAt,
            role: highestUserRoleSql,
          })
          .from(users)
          .where(inArray(users.id, meaningPersonIds)),
      );
    }
    if (meaningIds.length > 0) {
      batchKeys.push('translations');
      batchQueries.push(
        this.db
          .select()
          .from(meaningTranslations)
          .where(
            and(inArray(meaningTranslations.meaningId, meaningIds), isNull(meaningTranslations.deletedAt)),
          ),
      );
      batchKeys.push('examples');
      batchQueries.push(
        this.db
          .select()
          .from(examples)
          .where(
            and(
              inArray(examples.meaningId, meaningIds),
              isNull(examples.deletedAt),
              childRowStatusFilter(examples),
            ),
          ),
      );
    }

    batchKeys.push('categories');
    batchQueries.push(
      this.db
        .select({ id: categories.id, name: categories.name })
        .from(wordCategories)
        .innerJoin(categories, eq(wordCategories.categoryId, categories.id))
        .where(eq(wordCategories.wordId, wordRow.id)),
    );

    batchKeys.push('pronunciations');
    batchQueries.push(
      this.db
        .select()
        .from(pronunciations)
        .where(
          and(
            eq(pronunciations.wordId, wordRow.id),
            isNull(pronunciations.deletedAt),
            childRowStatusFilter(pronunciations),
          ),
        ),
    );

    batchKeys.push('images');
    batchQueries.push(
      this.db
        .select()
        .from(wordImages)
        .where(
          and(
            eq(wordImages.wordId, wordRow.id),
            isNull(wordImages.deletedAt),
            childRowStatusFilter(wordImages),
          ),
        ),
    );

    batchKeys.push('audios');
    batchQueries.push(
      this.db
        .select()
        .from(wordAudios)
        .where(
          and(
            eq(wordAudios.wordId, wordRow.id),
            isNull(wordAudios.deletedAt),
            childRowStatusFilter(wordAudios),
          ),
        ),
    );

    batchKeys.push('related');
    batchQueries.push(
      this.db
        .select({
          wordId: lexicalRelations.targetWordId,
          relationType: lexicalRelations.relationType,
          lemma: words.lemma,
        })
        .from(lexicalRelations)
        .innerJoin(words, eq(words.id, lexicalRelations.targetWordId))
        .where(
          and(
            eq(lexicalRelations.sourceWordId, wordRow.id),
            isNull(lexicalRelations.deletedAt),
            // PRD relasi-lemma: baris pending/rejected tidak tampil publik
            includeAll
              ? undefined
              : statuses
                ? and(
                    inArray(lexicalRelations.status, statuses as ChildStatus[]),
                    inArray(words.status, statuses),
                    isNull(words.deletedAt),
                  )
                : and(
                    eq(lexicalRelations.status, 'published'),
                    eq(words.status, 'published'),
                    isNull(words.deletedAt),
                  ),
          ),
        )
        .orderBy(asc(words.lemma)),
    );

    batchKeys.push('appears');
    batchQueries.push(
      this.db
        .select({
          wordId: lexicalRelations.sourceWordId,
          relationType: lexicalRelations.relationType,
          lemma: words.lemma,
        })
        .from(lexicalRelations)
        .innerJoin(words, eq(words.id, lexicalRelations.sourceWordId))
        .where(
          and(
            eq(lexicalRelations.targetWordId, wordRow.id),
            isNull(lexicalRelations.deletedAt),
            includeAll
              ? undefined
              : statuses
                ? and(
                    inArray(lexicalRelations.status, statuses as ChildStatus[]),
                    inArray(words.status, statuses),
                    isNull(words.deletedAt),
                  )
                : and(
                    eq(lexicalRelations.status, 'published'),
                    eq(words.status, 'published'),
                    isNull(words.deletedAt),
                  ),
          ),
        )
        .orderBy(asc(words.lemma)),
    );

batchKeys.push('variants');
batchQueries.push(
this.db
.select()
.from(wordVariants)
.where(and(eq(wordVariants.wordId, wordRow.id), isNull(wordVariants.deletedAt))),
);
// PRD relasi-lemma: kelompok makna published milik kata ini (hanya saat
// publik; layar review tidak butuh - anggota pending tidak tayang).
// Join 2 tingkat dalam 1 query (member → group, member → word) supaya
// tidak menambah subrequest.
if (!includeAll) {
batchKeys.push('groups');
batchQueries.push(
this.db
.select({
groupId: wordGroups.id,
groupName: wordGroups.name,
groupDescription: wordGroups.description,
memberWordId: wgmWord.id,
memberNotes: wgmOther.notes,
memberLemma: wgmWord.lemma,
})
.from(wgmSelf)
.innerJoin(
wordGroups,
and(
eq(wordGroups.id, wgmSelf.groupId),
eq(wordGroups.status, 'published'),
isNull(wordGroups.deletedAt),
),
)
.innerJoin(wgmOther, eq(wgmOther.groupId, wgmSelf.groupId))
.innerJoin(
wgmWord,
and(
eq(wgmWord.id, wgmOther.wordId),
eq(wgmWord.status, 'published'),
isNull(wgmWord.deletedAt),
),
)
.where(
and(
eq(wgmSelf.wordId, wordRow.id),
eq(wgmSelf.status, 'published'),
isNull(wgmSelf.deletedAt),
// kecuali kata ini sendiri di dalam kelompoknya
ne(wgmWord.id, wordRow.id),
eq(wgmOther.status, 'published'),
isNull(wgmOther.deletedAt),
),
)
.orderBy(asc(wordGroups.name), asc(wgmWord.lemma)),
);

// api#142 #6: karya + content_links ikut children batch (bukan +2 execute).
batchKeys.push('appearsInKarya');
batchQueries.push(
  this.db
    .select({
      karyaSlug: karyas.slug,
      karyaTitle: karyas.title,
      excerptId: karyaExcerpts.id,
      excerptKind: karyaExcerpts.kind,
      text: karyaExcerpts.text,
      start: karyaLemmaLinks.start,
      end: karyaLemmaLinks.end,
    })
    .from(karyaLemmaLinks)
    .innerJoin(karyaExcerpts, eq(karyaExcerpts.id, karyaLemmaLinks.excerptId))
    .innerJoin(karyas, eq(karyas.id, karyaExcerpts.karyaId))
    .where(
      and(
        eq(karyaLemmaLinks.wordId, wordRow.id),
        eq(karyaLemmaLinks.status, 'active'),
        eq(karyaExcerpts.publishStatus, 'published'),
        isNull(karyaExcerpts.deletedAt),
        ne(karyaExcerpts.rightsStatus, 'unknown'),
        inArray(karyaExcerpts.rightsStatus, [...KARYA_EXCERPT_LEMMA_LINK_RIGHTS]),
        eq(karyas.publishStatus, 'published'),
        isNull(karyas.deletedAt),
      ),
    )
    .orderBy(asc(karyas.title), asc(karyaExcerpts.createdAt), asc(karyaLemmaLinks.start))
    .limit(50),
);

batchKeys.push('contentLinkEdges');
batchQueries.push(
  this.db
    .select({
      aKind: contentLinks.aKind,
      aId: contentLinks.aId,
      bKind: contentLinks.bKind,
      bId: contentLinks.bId,
    })
    .from(contentLinks)
    .where(
      or(
        and(eq(contentLinks.aKind, 'word'), eq(contentLinks.aId, wordRow.id)),
        and(eq(contentLinks.bKind, 'word'), eq(contentLinks.bId, wordRow.id)),
      ),
    ),
);
}

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const batchResults = (await this.db.batch(batchQueries as any)) as any[];
    const pick = <T>(key: string): T[] => {
      const i = batchKeys.indexOf(key);
      return i >= 0 ? ((batchResults[i] ?? []) as T[]) : [];
    };

    const wcRows = pick<{
      id: string;
      code: string;
      name: string;
      alias: string | null;
      description: string | null;
      parentId: string | null;
    }>('wc');
    const wcById = new Map(wcRows.map((wc) => [wc.id, wc]));

    const meaningPeopleRows = pick<{
      id: string;
      username: string;
      displayName: string | null;
      avatarUrl: string | null;
      deletedAt: Date | null;
      role: string | null;
    }>('meaningPeople');
    const meaningPersonById = new Map(meaningPeopleRows.map((u) => [u.id, u]));

    const translationRows = pick<(typeof meaningTranslations.$inferSelect)>('translations');
    const exampleRows = pick<(typeof examples.$inferSelect)>('examples');
    const categoryRows = pick<{ id: string; name: string }>('categories');
    const pronRows = pick<(typeof pronunciations.$inferSelect)>('pronunciations');
    const imageRows = pick<(typeof wordImages.$inferSelect)>('images');
    const audioRows = pick<(typeof wordAudios.$inferSelect)>('audios');
const relatedRows = pick<{ wordId: string; relationType: string; lemma: string }>('related');
const appearsRows = pick<{ wordId: string; relationType: string; lemma: string }>('appears');
const variantRows = pick<(typeof wordVariants.$inferSelect)>('variants');
const groupRows = pick<{
groupId: string;
groupName: string;
groupDescription: string | null;
memberWordId: string;
memberNotes: string | null;
memberLemma: string;
}>('groups');
    const appearsInKaryaRows = pick<{
      karyaSlug: string;
      karyaTitle: string;
      excerptId: string;
      excerptKind: string;
      text: string;
      start: number;
      end: number;
    }>('appearsInKarya');
    const contentLinkEdgeRows = pick<{
      aKind: string;
      aId: string;
      bKind: string;
      bId: string;
    }>('contentLinkEdges');

    return {
      ...toWord(wordRow),
      verifier:
        joined.verifierUsername != null && joined.verifierRole != null
          ? {
              username: publicAccountName(joined.verifierUsername, joined.verifierDeletedAt)!,
              displayName: publicAccountDisplayName(
                joined.verifierDisplayName,
                joined.verifierUsername,
                joined.verifierDeletedAt,
              )!,
              role: joined.verifierRole,
            }
          : null,
      creator:
        joined.creatorUsername != null && joined.creatorRole != null
          ? {
              username: publicAccountName(joined.creatorUsername, joined.creatorDeletedAt)!,
              displayName: publicAccountDisplayName(
                joined.creatorDisplayName,
                joined.creatorUsername,
                joined.creatorDeletedAt,
              )!,
              role: joined.creatorRole,
            }
          : null,
      importSource:
        wordRow.importSessionId != null && joined.sessionSupportName != null
          ? {
              supportName: joined.sessionSupportName,
              supportType:
                joined.sessionSupportType === 'web' ||
                joined.sessionSupportType === 'book' ||
                joined.sessionSupportType === 'article' ||
                joined.sessionSupportType === 'other'
                  ? joined.sessionSupportType
                  : null,
              supportAddress: joined.sessionSupportAddress,
              supportTitle: joined.sessionSupportTitle,
              supportDesc: joined.sessionSupportDesc,
            }
          : null,
      meanings: meaningRows.map((m) => ({
        id: m.id,
        wordId: m.wordId,
        wordClass: m.wordClassId
          ? (() => {
              const wc = wcById.get(m.wordClassId)!;
              return {
                id: wc.id,
                code: wc.code,
                name: wc.name,
                alias: wc.alias,
                description: wc.description,
                parentId: wc.parentId,
              };
            })()
          : null,
        // 04: provenance - null = makna mandiri/sudah di-override
        inheritedFromMeaningId: m.inheritedFromMeaningId,
        definition: m.definition,
        isHaveDefinition: m.isHaveDefinition,
        isHaveTranslation: m.isHaveTranslation,
        meaningSource: (m.meaningSource as 'manual' | 'kbbi' | 'kbbi_edited') ?? 'manual',
        orderIndex: m.orderIndex,
        notes: m.notes,
        isVerified: m.isVerified === true,
        needsReview: m.needsReview === true,
        verifiedAt: m.isVerified && m.verifiedAt ? m.verifiedAt : null,
        creator: (() => {
          if (!m.createdBy) return null;
          const person = meaningPersonById.get(m.createdBy);
          if (!person || person.role == null) return null;
          const username = publicAccountName(person.username, person.deletedAt);
          const displayName = publicAccountDisplayName(
            person.displayName,
            person.username,
            person.deletedAt,
          );
          if (!username || !displayName) return null;
          return {
            username,
            displayName,
            // #231: avatar kecil per makna; akun terhapus = tidak tayang.
            avatarUrl: person.deletedAt ? null : (person.avatarUrl ?? null),
            role: person.role,
          };
        })(),
        verifier: (() => {
          if (!m.isVerified || !m.verifiedBy) return null;
          const person = meaningPersonById.get(m.verifiedBy);
          if (!person || person.role == null) return null;
          const username = publicAccountName(person.username, person.deletedAt);
          const displayName = publicAccountDisplayName(
            person.displayName,
            person.username,
            person.deletedAt,
          );
          if (!username || !displayName) return null;
          return { username, displayName, role: person.role };
        })(),
        translations: translationRows
          .filter((t) => t.meaningId === m.id)
          .map((t) => ({
            languageId: t.languageId,
            translationText: t.translationText,
            translationType: t.translationType,
            translationAllowsComma: t.translationAllowsComma ?? false,
          })),
        examples: exampleRows
          .filter((e) => e.meaningId === m.id)
          .map((e) => {
            const exampleAudios = audioRows
              .filter((a) => a.exampleId === e.id)
              .map((a) => ({
                id: a.id,
                url: a.url,
                dialectId: a.dialectId,
                speakerName: a.speakerName,
                durationMs: a.durationMs,
                isPrimary: a.isPrimary,
                mimeType: a.mimeType,
                // Publik butuh is_verified untuk badge Menunggu pengecekan
                isVerified: a.isVerified,
                ...(includeAll
                  ? {
                      status: a.status as ChildStatus,
                      isCorrected: a.isCorrected,
                    }
                  : {}),
              }));
            // Primary dulu, lalu terbaru (createdAt desc via ULID id)
            exampleAudios.sort((x, y) => {
              if (x.isPrimary !== y.isPrimary) return x.isPrimary ? -1 : 1;
              return y.id.localeCompare(x.id);
            });
            return {
              id: e.id,
              sourceLanguageId: e.sourceLanguageId,
              sourceSentence: e.sourceSentence,
              targetLanguageId: e.targetLanguageId,
              targetSentence: e.targetSentence,
              sourceType: e.sourceType,
              audios: exampleAudios,
              // Publik butuh is_verified untuk badge Menunggu pengecekan
              isVerified: e.isVerified,
              ...(includeAll
                ? {
                    status: e.status as ChildStatus,
                    isCorrected: e.isCorrected,
                  }
                : {}),
            };
          }),
      })),
      categories: categoryRows,
      pronunciations: pronRows.map((p) => ({
        id: p.id,
        notation: p.notation,
        value: p.value,
        dialectId: p.dialectId,
        // Publik butuh is_verified untuk badge Menunggu pengecekan
        isVerified: p.isVerified,
        ...(includeAll
          ? { status: p.status as ChildStatus, isCorrected: p.isCorrected }
          : {}),
      })),
      images: imageRows.map((i) => ({
        id: i.id,
        url: i.url,
        provider: i.provider,
        // Untuk round-trip PUT edit: provider_file_id WAJIB dikirim ulang
        // di images[] (full-replace) - tanpa ini gambar terhapus senyap
        providerFileId: i.providerFileId,
        sha: i.sha ?? null,
        altText: i.altText,
        isPrimary: i.isPrimary,
        contentWarnings: toContentWarnings(i.contentWarnings),
        attribution: i.attribution ?? null,
        isVerified: i.isVerified,
        sourceType: i.sourceType ?? null,
        sourceReference: i.sourceReference ?? null,
        ...(includeAll
          ? { status: i.status as ChildStatus, isCorrected: i.isCorrected }
          : {}),
      })),
      audios: (() => {
        const wordLevel = audioRows
          .filter((a) => a.exampleId == null)
          .map((a) => ({
            id: a.id,
            url: a.url,
            dialectId: a.dialectId,
            speakerName: a.speakerName,
            durationMs: a.durationMs,
            isPrimary: a.isPrimary,
            mimeType: a.mimeType,
            // Publik butuh is_verified untuk badge Menunggu pengecekan
            isVerified: a.isVerified,
            ...(includeAll
              ? {
                  status: a.status as ChildStatus,
                  isCorrected: a.isCorrected,
                }
              : {}),
          }));
        wordLevel.sort((x, y) => {
          if (x.isPrimary !== y.isPrimary) return x.isPrimary ? -1 : 1;
          return y.id.localeCompare(x.id);
        });
        return wordLevel;
      })(),
    relatedWords: relatedRows,
    appearsIn: appearsRows,
    appearsInKarya: appearsInKaryaRows.map((r) => ({
      karyaSlug: r.karyaSlug,
      karyaTitle: r.karyaTitle,
      excerptId: r.excerptId,
      excerptKind: r.excerptKind,
      start: r.start,
      end: r.end,
      snippet: r.text.slice(r.start, r.end),
    })),
    relatedContentEdges: contentLinkEdgeRows.map((r) => ({
      aKind: r.aKind,
      aId: r.aId,
      bKind: r.bKind,
      bId: r.bId,
    })),
    // PRD relasi-lemma: kelompok makna published (array kosong saat tak ada).
    meaningGroups: groupRows
      .map((g) => ({
        groupId: g.groupId,
        name: g.groupName,
        description: g.groupDescription,
        members: groupRows
          .filter((m) => m.groupId === g.groupId && m.memberWordId !== wordRow.id)
          .map((m) => ({
            wordId: m.memberWordId,
            lemma: m.memberLemma,
            notes: m.memberNotes,
          })),
      }))
      .filter((g, i, arr) => arr.findIndex((x) => x.groupId === g.groupId) === i),
      variants: variantRows.map((v) => ({
        id: v.id,
        form: v.form,
        variantType: v.variantType,
        affixType: v.affixType,
        affixValue: v.affixValue,
        dialectId: v.dialectId,
        notes: v.notes,
      })),
    };
  }

  // 28-api-word-of-the-day.md: deterministik per tanggal WIB.
  // SQLite tidak punya md5() - SHA-256 di app (Web Crypto, Workers-safe).
  async findWordOfDayId(date: string): Promise<string | null> {
    const rows = await this.db
      .select({ id: words.id })
      .from(words)
      .where(
        and(
          eq(words.status, 'published'),
          eq(words.isVerified, true),
          isNull(words.deletedAt),
          feedSafeUsageLabelsSql(),
        ),
      );
    if (rows.length === 0) return null;

    const encoder = new TextEncoder();
    async function sha256Hex(input: string): Promise<string> {
      const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    }

    let bestId = rows[0].id;
    let bestHash = await sha256Hex(`${bestId}:${date}`);
    for (let i = 1; i < rows.length; i++) {
      const id = rows[i].id;
      const h = await sha256Hex(`${id}:${date}`);
      if (h < bestHash) {
        bestHash = h;
        bestId = id;
      }
    }
    return bestId;
  }

  // Cursor-based (Section 13): cursor = ULID id item terakhir, id DESC,
  // fetch limit+1 untuk has_more - tanpa OFFSET, tanpa COUNT(*).
  // Dua arah: 'lemma' (Sambas→Indonesia, default) atau 'translation'
  // (Indonesia→Sambas: cari meaning_translations.translation_text,
  // hasil = kata Sambas-nya + teks terjemahan yang cocok)
  async search(params: SearchParams): Promise<CursorPage<WordSummary>> {
    if (params.searchIn === 'translation') {
      return this.searchByTranslation(params);
    }

    const resolved = resolveWordSearchMatch(params.q ?? '', params.qMatch ?? 'contains');
    const { qMatch, phrase, terms } = resolved;
    const ftsEligible = wordSearchFtsEligible(resolved);

    // FTS bm25 path: cursor "o:<offset>" (page 1 = tanpa cursor). Cursor id
    // plain (lama / fallback) -> LIKE words.id DESC. Offset dipilih karena
    // rank bm25 tidak bisa jadi keyset stabil; index kamus jarang berubah
    // di tengah sesi pencarian, drift offset kecil dan bisa diterima.
    // api#142 #5: FTS sukses + 0 hit = halaman kosong (jangan LIKE full-scan).
    // Index throw → fallback LIKE. Term pendek / verifier / needs_review → LIKE.
    // FTS hanya untuk korpus published publik. Mode verifikator (ada
    // pending_review di statuses) pakai LIKE supaya pending ketemu.
    const verifierBrowse = Boolean(params.statuses?.includes('pending_review'));
    // needs_review = filter makna: FTS page bisa kosong/tipis → LIKE path.
    const needsReviewBrowse = params.needsReview !== undefined;
    let ftsOffset = -1;
    if (
      this.searchIndex &&
      ftsEligible &&
      params.published === true &&
      !verifierBrowse &&
      !needsReviewBrowse
    ) {
      if (params.cursor === undefined) ftsOffset = 0;
      else if (/^o:\d+$/.test(params.cursor)) ftsOffset = Number(params.cursor.slice(2));
    }
    let orderedIds: string[] | null = null;
    if (ftsOffset >= 0) {
      try {
        const ftsMatch = buildWordSearchFtsMatch(resolved);
        if (ftsMatch) {
          const hits = await this.searchIndex!.search(ftsMatch, params.limit + 1, ftsOffset);
          orderedIds = hits.map((h) => h.wordId);
        }
      } catch {
        orderedIds = null; // index rusak -> fallback LIKE
      }
    }

    // FTS eligible + 0 hit: stop di sini. LIKE %q% atas seluruh kamus = high-read.
    if (orderedIds !== null && orderedIds.length === 0) {
      return { items: [], nextCursor: null, hasMore: false };
    }

    // Narrow: FTS hit → hydrate by id (tanpa LIKE ulang di WHERE).
    const usingFtsEarly = orderedIds !== null;
    const where = and(
      isNull(words.deletedAt),
      // statuses (verifikator) mengalahkan published true/false/omit
      params.statuses?.length
        ? inArray(words.status, params.statuses)
        : params.published === true
          ? eq(words.status, 'published')
          : params.published === false
            ? ne(words.status, 'published')
            : undefined,
      // 11-api-variasi-penulisan.md: q cocok lemma ATAU bentuk variasi
      // (mis. cari "ketex" menemukan entri "ketek"). EXISTS - bukan JOIN -
      // supaya hasil tetap satu baris per kata (cursor words.id aman).
      // FTS path: teks sudah difilter index; jangan LIKE/EXISTS lagi (api#142 #5).
      !usingFtsEarly && (qMatch === 'contains' ? phrase.length > 0 : terms.length > 0)
        ? qMatch === 'contains'
          ? or(
              ilikeCompat(words.lemma, `%${escapeLike(phrase)}%`),
              sql`EXISTS (SELECT 1 FROM ${wordVariants} v WHERE v.word_id = ${words.id} AND v.deleted_at IS NULL AND lower(v.form) LIKE ${`%${escapeLike(phrase)}%`})`,
            )
          : or(
              ...terms.flatMap((t) => [
                ilikeCompat(words.lemma, `%${escapeLike(t)}%`),
                sql`EXISTS (SELECT 1 FROM ${wordVariants} v WHERE v.word_id = ${words.id} AND v.deleted_at IS NULL AND lower(v.form) LIKE ${`%${escapeLike(t)}%`})`,
              ]),
            )
        : undefined,
      params.wordType ? eq(words.wordType, params.wordType) : undefined,
      params.isVerified === undefined ? undefined : eq(words.isVerified, params.isVerified),
      params.trustedOnly ? wordTrustedSql(words) : undefined,
      // Kategori publik (multi OR / tunggal compat).
      publicCategoryExistsSql(
        resolvePublicCategoryFilter({
          category: params.category,
          categories: params.categories,
        }),
      ),
      // Media: true flags digabung OR. Admin hasImage=false = NOT EXISTS.
      publicMediaEnrichmentSql({
        hasAudio: params.hasAudio,
        hasImage: params.hasImage === true ? true : undefined,
        hasExample: params.hasExample,
        hasPronunciation: params.hasPronunciation,
      }),
      params.hasImage === false
        ? sql`NOT EXISTS (SELECT 1 FROM ${wordImages} wi WHERE wi.word_id = ${words.id} AND wi.deleted_at IS NULL)`
        : undefined,
      // Admin G5: filter makna needs_review (net jelek setelah verified).
      params.needsReview === undefined
        ? undefined
        : params.needsReview
          ? sql`EXISTS (SELECT 1 FROM ${meanings} m WHERE m.word_id = ${words.id} AND m.deleted_at IS NULL AND m.needs_review = 1)`
          : sql`NOT EXISTS (SELECT 1 FROM ${meanings} m WHERE m.word_id = ${words.id} AND m.deleted_at IS NULL AND m.needs_review = 1)`,
      // Cursor LIKE path = plain word id; cursor FTS "o:N" tidak lewat sini.
      params.cursor && ftsOffset < 0 && !/^o:\d+$/.test(params.cursor)
        ? lt(words.id, params.cursor)
        : undefined,
    );

    // Narrow eksplisit: TS tidak mengalirkan `usingFts` boolean ke array.
    const usingFts = orderedIds !== null;
    const ftsIds = usingFts ? orderedIds : null;
    // Urutan: FTS aktif -> ikut skor bm25 dari orderedIds (CASE per id);
    // else -> words.id DESC (keyset cursor tetap kompatibel).
    const orderExpr = ftsIds
      ? sql`CASE words.id ${sql.join(
          ftsIds.map((id, i) => sql`WHEN ${id} THEN ${i}`),
          sql` `,
        )} ELSE ${ftsIds.length} END`
      : desc(words.id);
    const rows = await this.db
      .select({
        id: words.id,
        lemma: words.lemma,
        languageId: words.languageId,
        languageCode: languages.code,
        wordType: words.wordType,
        usageLabels: words.usageLabels,
        isVerified: words.isVerified,
        status: words.status,
      })
      .from(words)
      .innerJoin(languages, eq(words.languageId, languages.id))
      .where(
        ftsIds
          ? and(where, inArray(words.id, ftsIds))
          : where,
      )
      .orderBy(orderExpr)
      .limit(params.limit + 1);

    const hasMore = rows.length > params.limit;
    const page: WordSummary[] = (hasMore ? rows.slice(0, params.limit) : rows).map((r) => ({
      id: r.id,
      lemma: r.lemma,
      languageId: r.languageId,
      languageCode: r.languageCode,
      wordType: r.wordType as Word['wordType'],
      usageLabels: toUsageLabels(r.usageLabels),
      isVerified: r.isVerified,
      status: r.status as WordStatus,
      sense: null,
    }));

    // 11: isi matched_variant HANYA untuk item yang match lewat variasi
    // (bukan lemma) - satu query tambahan untuk ≤ limit baris, bukan N+1.
    if (terms.length > 0 && page.length > 0) {
      const variantRows = await this.db
        .select({ wordId: wordVariants.wordId, form: wordVariants.form })
        .from(wordVariants)
        .where(
          and(
            inArray(
              wordVariants.wordId,
              page.map((p) => p.id),
            ),
            isNull(wordVariants.deletedAt),
            or(...terms.map((t) => ilikeCompat(wordVariants.form, `%${escapeLike(t)}%`))),
          ),
        );
      const variantByWord = new Map<string, string>();
      for (const v of variantRows) {
        if (!variantByWord.has(v.wordId)) variantByWord.set(v.wordId, v.form);
      }
      for (const p of page) {
        // match lemma (penentu JS setara ilike untuk alfabet Latin) → tanpa
        // matched_variant (kontrak: field hanya saat cocok via variasi)
        const lemmaLower = p.lemma.toLowerCase();
        if (terms.some((t) => lemmaLower.includes(t))) continue;
        const matched = variantByWord.get(p.id);
        if (matched) p.matchedVariant = matched;
      }
    }

    await this.attachListGlosses(page, params.trustedOnly);

    // FTS path: cursor offset berikutnya; LIKE path: id item terakhir (kontrak lama).
    const nextCursor =
      hasMore && page.length > 0
        ? usingFts
          ? `o:${ftsOffset + params.limit}`
          : page[page.length - 1].id
        : null;
    return {
      items: page,
      nextCursor,
      hasMore,
    };
  }

  // PRD relasi-lemma: anggota kelompok published milik kata-kata ini
  // (Bukan kata-katanya sendiri). Satu query IN + join group + word,
  // hemat subrequest. Dipakai SearchWordsUseCase untuk perluasan hasil.
  async findRelatedGroupMembers(wordIds: string[]): Promise<WordSummary[]> {
    if (wordIds.length === 0) return [];
    const rows = await this.db
      .select({
        id: wgmWord.id,
        lemma: wgmWord.lemma,
        languageId: wgmWord.languageId,
        languageCode: languages.code,
        wordType: wgmWord.wordType,
        usageLabels: wgmWord.usageLabels,
        isVerified: wgmWord.isVerified,
        status: wgmWord.status,
      })
      .from(wgmSelf)
      .innerJoin(
        wordGroups,
        and(
          eq(wordGroups.id, wgmSelf.groupId),
          eq(wordGroups.status, 'published'),
          isNull(wordGroups.deletedAt),
        ),
      )
      .innerJoin(wgmOther, eq(wgmOther.groupId, wgmSelf.groupId))
      .innerJoin(
        wgmWord,
        and(
          eq(wgmWord.id, wgmOther.wordId),
          eq(wgmWord.status, 'published'),
          wordTrustedSql(wgmWord),
          isNull(wgmWord.deletedAt),
        ),
      )
      .innerJoin(languages, eq(wgmWord.languageId, languages.id))
      .where(
        and(
          inArray(wgmSelf.wordId, wordIds),
          eq(wgmSelf.status, 'published'),
          isNull(wgmSelf.deletedAt),
          eq(wgmOther.status, 'published'),
          isNull(wgmOther.deletedAt),
        ),
      );

    // dedupe: satu kata bisa muncul lewat beberapa kelompok/anggota
    const seen = new Set(wordIds);
    const out: WordSummary[] = [];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({
        id: r.id,
        lemma: r.lemma,
        languageId: r.languageId,
        languageCode: r.languageCode,
        wordType: r.wordType as Word['wordType'],
        usageLabels: toUsageLabels(r.usageLabels),
        isVerified: r.isVerified,
        status: r.status as WordStatus,
        sense: null,
      });
    }
    if (out.length > 0) await this.attachListGlosses(out, true);
    return out;
  }

  // PRD relasi-lemma: map wordId → daftar groupId published (audit/perluasan).
  async listGroupIdsByWordIds(wordIds: string[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    if (wordIds.length === 0) return out;
    const rows = await this.db
      .select({ wordId: wgmSelf.wordId, groupId: wgmSelf.groupId })
      .from(wgmSelf)
      .innerJoin(
        wordGroups,
        and(
          eq(wordGroups.id, wgmSelf.groupId),
          eq(wordGroups.status, 'published'),
          isNull(wordGroups.deletedAt),
        ),
      )
      .where(
        and(
          inArray(wgmSelf.wordId, wordIds),
          eq(wgmSelf.status, 'published'),
          isNull(wgmSelf.deletedAt),
        ),
      );
    for (const r of rows) {
      const list = out.get(r.wordId);
      if (list) list.push(r.groupId);
      else out.set(r.wordId, [r.groupId]);
    }
    return out;
  }

  // PRD relasi-lemma: guard siklus derived_from. True bila target sudah
  // bisa menjangkau source (menambah edge source→target = siklus). Satu
  // query recursive (aturan hemat subrequest; batas kedalaman 10 pragmatis).
  async hasDerivedFromPath(sourceWordId: string, targetWordId: string): Promise<boolean> {
    const rows = await this.db.all<{ hit: number }>(sql`
      WITH RECURSIVE walk(word_id) AS (
        SELECT ${targetWordId}
        UNION
        SELECT lr.source_word_id
        FROM lexical_relations lr
        JOIN walk w ON lr.target_word_id = w.word_id
        WHERE lr.relation_type = 'derived_from'
          AND lr.deleted_at IS NULL
          AND lr.status = 'published'
          AND w.word_id != ${sourceWordId}
        LIMIT 1000
      )
      SELECT 1 AS hit FROM walk WHERE word_id = ${sourceWordId} LIMIT 1
    `);
    return rows.length > 0;
  }

  // 18-api-list-words.md - browsing A-Z: keyset (lower(lemma) COLLATE "C", id).
  // Bukan ORDER BY lemma mentah: collation DB (staging sering "C") membuat
  // "Zebra" < "apam" (ASCII kapital sebelum huruf kecil) → list tampak acak.
  // Index words_lemma_az_idx menopang ekspresi yang sama.
  async listAtoZ(params: ListAtoZParams): Promise<CursorPage<WordSummary>> {
    const lemmaAz = sql`lower(${words.lemma})`;
    const q = params.q?.trim() ?? '';
    const letter = params.letter?.trim().toLowerCase();
    // Browse tanpa q: jangan ekspos kasar/diskriminatif di listing publik.
    // `letter` = prefix A-Z (panel beranda); `q` = contains (kotak filter).
    // Gate publik: published + trustedOnly. Verifikator: statuses (pending+published).
    const where = and(
      isNull(words.deletedAt),
      params.referenceEligible
        ? wordReferenceEligibleSql()
        : params.statuses?.length
          ? inArray(words.status, params.statuses)
          : eq(words.status, 'published'),
      q ? ilikeCompat(words.lemma, `%${escapeLike(q)}%`) : browseSafeUsageLabelsSql(),
      letter ? sql`${lemmaAz} LIKE ${`${escapeLike(letter)}%`}` : undefined,
      params.wordType ? eq(words.wordType, params.wordType) : undefined,
      params.referenceEligible || params.isVerified === undefined
        ? undefined
        : eq(words.isVerified, params.isVerified),
      params.trustedOnly ? wordTrustedSql(words) : undefined,
      // Filter kategori + kelengkapan media (EXISTS, 1 baris/kata).
      publicCategoryExistsSql(
        resolvePublicCategoryFilter({
          category: params.category,
          categories: params.categories,
        }),
      ),
      publicMediaEnrichmentSql({
        hasAudio: params.hasAudio,
        hasImage: params.hasImage,
        hasExample: params.hasExample,
        hasPronunciation: params.hasPronunciation,
      }),
      params.cursor
        ? sql`(${lemmaAz}, ${words.id}) > (lower(${params.cursor.lemma}), ${params.cursor.id})`
        : undefined,
    );

    const rows = await this.db
      .select({
        id: words.id,
        lemma: words.lemma,
        languageId: words.languageId,
        languageCode: languages.code,
        wordType: words.wordType,
        usageLabels: words.usageLabels,
        isVerified: words.isVerified,
        status: words.status,
        updatedAt: words.updatedAt,
      })
      .from(words)
      .innerJoin(languages, eq(words.languageId, languages.id))
      .where(where)
      .orderBy(lemmaAz, asc(words.id))
      .limit(params.limit + 1);

    const hasMore = rows.length > params.limit;
    const page: WordSummary[] = (hasMore ? rows.slice(0, params.limit) : rows).map((r) => ({
      id: r.id,
      lemma: r.lemma,
      languageId: r.languageId,
      languageCode: r.languageCode,
      wordType: r.wordType as Word['wordType'],
      usageLabels: toUsageLabels(r.usageLabels),
      isVerified: r.isVerified,
      status: r.status as WordStatus,
      updatedAt: r.updatedAt ?? null,
      sense: null,
    }));

    await this.attachListGlosses(page, params.trustedOnly);

    const last = page[page.length - 1];
    return {
      items: page,
      nextCursor: hasMore && last ? encodeListCursor({ lemma: last.lemma, id: last.id }) : null,
      hasMore,
    };
  }

  /**
   * Gloss daftar A-Z / search: `[n] makan,[v] santap`.
   * Semua makna published × terjemahan valid, urut orderIndex makna lalu id terjemahan.
   * Batch (bukan N+1) - pola sama attachSenses feed.
   * `verifiedOnly` (pembaca publik): makna menunggu tidak ikut gloss.
   */
  private async attachListGlosses(page: WordSummary[], verifiedOnly = false): Promise<void> {
    if (page.length === 0) return;

    const meaningRows = await this.db
      .select({
        id: meanings.id,
        wordId: meanings.wordId,
        wordClassId: meanings.wordClassId,
      })
      .from(meanings)
      .where(
        and(
          inArray(
            meanings.wordId,
            page.map((p) => p.id),
          ),
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
          verifiedOnly ? eq(meanings.isVerified, true) : undefined,
        ),
      )
      .orderBy(asc(meanings.orderIndex), asc(meanings.id));

    if (meaningRows.length === 0) return;

    // wordClassId nullable - inArray tidak menerima elemen nullable (pola
    // sama seperti findDetailById di atas)
    const classIds = [
      ...new Set(meaningRows.map((m) => m.wordClassId).filter((x): x is string => !!x)),
    ];
    const classRows = await this.db
      .select({ id: wordClasses.id, code: wordClasses.code })
      .from(wordClasses)
      .where(inArray(wordClasses.id, classIds));
    const codeByClassId = new Map(classRows.map((c) => [c.id, c.code]));

    const meaningIds = meaningRows.map((m) => m.id);
    const translationRows = await this.db
      .select({
        meaningId: meaningTranslations.meaningId,
        translationText: meaningTranslations.translationText,
      })
      .from(meaningTranslations)
      .where(
        and(
          inArray(meaningTranslations.meaningId, meaningIds),
          isNull(meaningTranslations.deletedAt),
          ne(meaningTranslations.translationText, '-'),
        ),
      )
      .orderBy(asc(meaningTranslations.id));

    const textsByMeaning = new Map<string, string[]>();
    for (const row of translationRows) {
      const text = row.translationText.trim();
      if (!text) continue;
      const list = textsByMeaning.get(row.meaningId);
      if (list) list.push(text);
      else textsByMeaning.set(row.meaningId, [text]);
    }

    const meaningsByWord = new Map<string, typeof meaningRows>();
    for (const row of meaningRows) {
      const list = meaningsByWord.get(row.wordId);
      if (list) list.push(row);
      else meaningsByWord.set(row.wordId, [row]);
    }

    for (const item of page) {
      const wordMeanings = meaningsByWord.get(item.id);
      if (!wordMeanings) continue;
      const parts: string[] = [];
      for (const meaning of wordMeanings) {
        if (!meaning.wordClassId) continue;
        const code = codeByClassId.get(meaning.wordClassId)?.trim();
        if (!code) continue;
        const texts = textsByMeaning.get(meaning.id);
        if (!texts) continue;
        for (const text of texts) {
          parts.push(`[${code}] ${text}`);
        }
      }
      item.sense = parts.length > 0 ? parts.join(',') : null;
    }
  }

  // Feed beranda: published, keyset (COALESCE(verified_at, created_at), id) DESC.
  // verified_at = waktu persetujuan; kata yang langsung tayang mengisi field
  // yang sama. Null → created_at supaya baris lama tetap muncul.
  async listLatest(params: ListLatestParams): Promise<CursorPage<LatestWordSummary>> {
    const approvedAtExpr = sql`COALESCE(${words.verifiedAt}, ${words.createdAt})`;
    const cursorEpoch = params.cursor
      ? Math.floor(params.cursor.approvedAt.getTime() / 1000)
      : undefined;

    const where = and(
      isNull(words.deletedAt),
      eq(words.status, 'published'),
      eq(words.isVerified, true),
      feedSafeUsageLabelsSql(),
      params.cursor
        ? sql`(${approvedAtExpr}, ${words.id}) < (${cursorEpoch}, ${params.cursor.id})`
        : undefined,
    );

    const rows = await this.db
      .select({
        id: words.id,
        lemma: words.lemma,
        languageId: words.languageId,
        languageCode: languages.code,
        wordType: words.wordType,
        usageLabels: words.usageLabels,
        isVerified: words.isVerified,
        status: words.status,
        verifiedAt: words.verifiedAt,
        createdAt: words.createdAt,
      })
      .from(words)
      .innerJoin(languages, eq(words.languageId, languages.id))
      .where(where)
      .orderBy(desc(approvedAtExpr), desc(words.id))
      .limit(params.limit + 1);

    const hasMore = rows.length > params.limit;
    const page: LatestWordSummary[] = (hasMore ? rows.slice(0, params.limit) : rows).map((r) => ({
      id: r.id,
      lemma: r.lemma,
      languageId: r.languageId,
      languageCode: r.languageCode,
      wordType: r.wordType as Word['wordType'],
      usageLabels: toUsageLabels(r.usageLabels),
      isVerified: r.isVerified,
      status: r.status as WordStatus,
      approvedAt: r.verifiedAt ?? r.createdAt,
      sense: null,
    }));

    await this.attachSenses(page);

    const last = page[page.length - 1];
    return {
      items: page,
      nextCursor: hasMore && last ? encodeLatestCursor({ approvedAt: last.approvedAt, id: last.id }) : null,
      hasMore,
    };
  }

  /** Satu batch makna + terjemahan untuk halaman feed. Bukan N+1. */
  private async attachSenses(page: LatestWordSummary[]): Promise<void> {
    if (page.length === 0) return;

    const meaningRows = await this.db
      .select({
        id: meanings.id,
        wordId: meanings.wordId,
        definition: meanings.definition,
        isHaveDefinition: meanings.isHaveDefinition,
      })
      .from(meanings)
      .where(
        and(
          inArray(
            meanings.wordId,
            page.map((p) => p.id),
          ),
          isNull(meanings.deletedAt),
          eq(meanings.status, 'published'),
        ),
      )
      .orderBy(asc(meanings.orderIndex), asc(meanings.id));

    const firstByWord = new Map<string, (typeof meaningRows)[number]>();
    for (const row of meaningRows) {
      if (!firstByWord.has(row.wordId)) firstByWord.set(row.wordId, row);
    }

    const needTranslation: string[] = [];
    const meaningIdByWord = new Map<string, string>();
    for (const item of page) {
      const meaning = firstByWord.get(item.id);
      if (!meaning) continue;
      const definition = meaning.definition.trim();
      if (meaning.isHaveDefinition && definition.length > 0 && definition !== '-') {
        item.sense = definition;
        continue;
      }
      needTranslation.push(meaning.id);
      meaningIdByWord.set(item.id, meaning.id);
    }

    if (needTranslation.length === 0) return;

    const translationRows = await this.db
      .select({
        meaningId: meaningTranslations.meaningId,
        translationText: meaningTranslations.translationText,
      })
      .from(meaningTranslations)
      .where(
        and(
          inArray(meaningTranslations.meaningId, needTranslation),
          isNull(meaningTranslations.deletedAt),
          ne(meaningTranslations.translationText, '-'),
        ),
      )
      .orderBy(asc(meaningTranslations.id));

    const textByMeaning = new Map<string, string>();
    for (const row of translationRows) {
      const text = row.translationText.trim();
      if (!text || textByMeaning.has(row.meaningId)) continue;
      textByMeaning.set(row.meaningId, text);
    }

    for (const item of page) {
      if (item.sense) continue;
      const meaningId = meaningIdByWord.get(item.id);
      if (!meaningId) continue;
      item.sense = textByMeaning.get(meaningId) ?? null;
    }
  }

  private async searchByTranslation(params: SearchParams): Promise<CursorPage<WordSummary>> {
    const resolved = resolveWordSearchMatch(params.q ?? '', params.qMatch ?? 'contains');
    const { qMatch, phrase, terms } = resolved;
    const where = and(
      isNull(words.deletedAt),
      params.statuses?.length
        ? inArray(words.status, params.statuses)
        : params.published === true
          ? eq(words.status, 'published')
          : params.published === false
            ? ne(words.status, 'published')
            : undefined,
      isNull(meanings.deletedAt),
      // Verifikator: makna published|pending_review. Publik: published saja.
      // Sentinel "-" bukan hasil bermakna untuk pencarian terjemahan.
      params.statuses?.length
        ? inArray(meanings.status, params.statuses as ChildStatus[])
        : eq(meanings.status, 'published'),
      ne(meaningTranslations.translationText, '-'),
      isNull(meaningTranslations.deletedAt),
      qMatch === 'contains'
        ? phrase.length > 0
          ? ilikeCompat(meaningTranslations.translationText, `%${escapeLike(phrase)}%`)
          : undefined
        : terms.length > 0
          ? or(...terms.map((t) => ilikeCompat(meaningTranslations.translationText, `%${escapeLike(t)}%`)))
          : undefined,
      params.translationLanguageId
        ? eq(meaningTranslations.languageId, params.translationLanguageId)
        : undefined,
      params.wordType ? eq(words.wordType, params.wordType) : undefined,
      params.isVerified === undefined ? undefined : eq(words.isVerified, params.isVerified),
      // Publik: cocokkan hanya ke makna terverifikasi (mobile#596), otomatis kata tepercaya.
      params.trustedOnly ? eq(meanings.isVerified, true) : undefined,
      publicCategoryExistsSql(
        resolvePublicCategoryFilter({
          category: params.category,
          categories: params.categories,
        }),
      ),
      publicMediaEnrichmentSql({
        hasAudio: params.hasAudio,
        hasImage: params.hasImage === true ? true : undefined,
        hasExample: params.hasExample,
        hasPronunciation: params.hasPronunciation,
      }),
      params.hasImage === false
        ? sql`NOT EXISTS (SELECT 1 FROM ${wordImages} wi WHERE wi.word_id = ${words.id} AND wi.deleted_at IS NULL)`
        : undefined,
      params.cursor ? lt(words.id, params.cursor) : undefined,
    );

    // Satu kata bisa punya banyak makna yang cocok - GROUP BY words.id
    // + min(translation_text) (setara DISTINCT ON + ORDER BY translation ASC).
    const rows = await this.db
      .select({
        id: words.id,
        lemma: words.lemma,
        languageId: words.languageId,
        languageCode: languages.code,
        wordType: words.wordType,
        usageLabels: words.usageLabels,
        isVerified: words.isVerified,
        status: words.status,
        matchedTranslation: sql<string>`min(${meaningTranslations.translationText})`,
      })
      .from(words)
      .innerJoin(meanings, eq(meanings.wordId, words.id))
      .innerJoin(meaningTranslations, eq(meaningTranslations.meaningId, meanings.id))
      .innerJoin(languages, eq(words.languageId, languages.id))
      .where(where)
      .groupBy(
        words.id,
        words.lemma,
        words.languageId,
        languages.code,
        words.wordType,
        words.usageLabels,
        words.isVerified,
        words.status,
      )
      .orderBy(desc(words.id))
      .limit(params.limit + 1);

    const hasMore = rows.length > params.limit;
    const page: WordSummary[] = (hasMore ? rows.slice(0, params.limit) : rows).map((r) => ({
      id: r.id,
      lemma: r.lemma,
      languageId: r.languageId,
      languageCode: r.languageCode,
      wordType: r.wordType as Word['wordType'],
      usageLabels: toUsageLabels(r.usageLabels),
      isVerified: r.isVerified,
      status: r.status as WordStatus,
      matchedTranslation: r.matchedTranslation,
      sense: null,
    }));

    await this.attachListGlosses(page, params.trustedOnly);

    return {
      items: page,
      nextCursor: hasMore && page.length > 0 ? page[page.length - 1].id : null,
      hasMore,
    };
  }

  async findMissingReferences(refs: ReferenceCheck): Promise<MissingReferences> {
    const uniqueIds = (ids: string[]) => [...new Set(ids)];
    const inline = refs.inline;

    // Gabungan id induk + kata inline - SATU batch (04: validasi
    // referensi bersama lalu error dipetakan ke field path yang benar)
    const allWordClassIds = uniqueIds([...refs.wordClassIds, ...inline.wordClassIds]);
    const allLanguageIds = uniqueIds([...refs.languageIds, ...inline.languageIds]);
    const allCategoryIds = uniqueIds([...refs.categoryIds, ...inline.categoryIds]);
    const allVariantDialectIds = uniqueIds([...refs.variantDialectIds, ...inline.variantDialectIds]);
    const relatedIds = uniqueIds(refs.relatedWordIds);

    // Semua SELECT independen → 1 subrequest Turso lewat db.batch (di luar tx).
    type BatchSlot =
      | 'language'
      | 'dialect'
      | 'related'
      | 'variantDialects'
      | 'wordClasses'
      | 'categories'
      | 'languages';
    const slots: BatchSlot[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const queries: any[] = [];

    slots.push('language');
    queries.push(
      this.db.select({ id: languages.id }).from(languages).where(eq(languages.id, refs.languageId)).limit(1),
    );

    if (refs.dialectId) {
      slots.push('dialect');
      queries.push(
        this.db.select({ id: dialects.id }).from(dialects).where(eq(dialects.id, refs.dialectId)).limit(1),
      );
    }

    if (relatedIds.length > 0) {
      slots.push('related');
      queries.push(
        this.db
          .select({ id: words.id })
          .from(words)
          .where(and(inArray(words.id, relatedIds), isNull(words.deletedAt))),
      );
    }

    if (allVariantDialectIds.length > 0) {
      slots.push('variantDialects');
      queries.push(
        this.db.select({ id: dialects.id }).from(dialects).where(inArray(dialects.id, allVariantDialectIds)),
      );
    }

    if (allWordClassIds.length > 0) {
      slots.push('wordClasses');
      queries.push(
        this.db
          .select({ id: wordClasses.id })
          .from(wordClasses)
          .where(and(inArray(wordClasses.id, allWordClassIds), isNull(wordClasses.deletedAt))),
      );
    }

    if (allCategoryIds.length > 0) {
      slots.push('categories');
      queries.push(
        this.db
          .select({ id: categories.id })
          .from(categories)
          .where(and(inArray(categories.id, allCategoryIds), isNull(categories.deletedAt))),
      );
    }

    if (allLanguageIds.length > 0) {
      slots.push('languages');
      queries.push(
        this.db.select({ id: languages.id }).from(languages).where(inArray(languages.id, allLanguageIds)),
      );
    }

    const results =
      queries.length > 0
        ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ((await this.db.batch(queries as any)) as { id: string }[][])
        : [];

    const bySlot = <T>(slot: BatchSlot): T[] => {
      const i = slots.indexOf(slot);
      if (i < 0) return [];
      return (results[i] ?? []) as T[];
    };

    const languageExists = bySlot<{ id: string }>('language').length > 0;
    const dialectExists = refs.dialectId ? bySlot<{ id: string }>('dialect').length > 0 : true;

    const relatedFound = new Set(bySlot<{ id: string }>('related').map((r) => r.id));
    const missingRelated = relatedIds.filter((id) => !relatedFound.has(id));

    const variantDialectFound = new Set(bySlot<{ id: string }>('variantDialects').map((r) => r.id));
    const missingDialects = uniqueIds(refs.variantDialectIds).filter((id) => !variantDialectFound.has(id));
    const missingInlineDialects = uniqueIds(inline.variantDialectIds).filter(
      (id) => !variantDialectFound.has(id),
    );

    const wcFound = new Set(bySlot<{ id: string }>('wordClasses').map((r) => r.id));
    const catFound = new Set(bySlot<{ id: string }>('categories').map((r) => r.id));
    const langFound = new Set(bySlot<{ id: string }>('languages').map((r) => r.id));

    return {
      languageId: !languageExists,
      dialectId: !dialectExists,
      languages: uniqueIds(refs.languageIds).filter((id) => !langFound.has(id)),
      wordClasses: uniqueIds(refs.wordClassIds).filter((id) => !wcFound.has(id)),
      categories: uniqueIds(refs.categoryIds).filter((id) => !catFound.has(id)),
      words: missingRelated,
      dialects: missingDialects,
      inlineWordClasses: uniqueIds(inline.wordClassIds).filter((id) => !wcFound.has(id)),
      inlineLanguages: uniqueIds(inline.languageIds).filter((id) => !langFound.has(id)),
      inlineCategories: uniqueIds(inline.categoryIds).filter((id) => !catFound.has(id)),
      inlineDialects: missingInlineDialects,
    };
  }

  async setVerified(
    id: string,
    data: { isVerified: boolean; verifiedBy: string; verifiedAt: Date },
  ): Promise<boolean> {
    // Hanya baris yang nilainya masih beda. Panggilan kedua (sudah sama)
    // mengembalikan false supaya use case bisa 409 tanpa menimpa verified_by.
    const updated = await this.db
      .update(words)
      .set({ isVerified: data.isVerified, verifiedBy: data.verifiedBy, verifiedAt: data.verifiedAt })
      .where(and(eq(words.id, id), isNull(words.deletedAt), ne(words.isVerified, data.isVerified)))
      .returning({ id: words.id });
    return updated.length > 0;
  }

  async setMeaningVerified(
    meaningId: string,
    data: {
      isVerified: boolean;
      verifiedBy: string;
      verifiedAt: Date;
      clearNeedsReview?: boolean;
    },
  ): Promise<{ wordId: string } | null> {
    const [existing] = await this.db
      .select({ id: meanings.id, wordId: meanings.wordId, isVerified: meanings.isVerified })
      .from(meanings)
      .where(and(eq(meanings.id, meaningId), isNull(meanings.deletedAt)))
      .limit(1);
    if (!existing) return null;
    if (existing.isVerified === data.isVerified) {
      // Idempoten untuk caller yang cek 409 sendiri lewat find dulu.
      return { wordId: existing.wordId };
    }
    if (data.isVerified) {
      await this.db
        .update(meanings)
        .set({
          isVerified: true,
          verifiedBy: data.verifiedBy,
          verifiedAt: data.verifiedAt,
          needsReview: false,
          updatedBy: data.verifiedBy,
          updatedAt: data.verifiedAt,
        })
        .where(eq(meanings.id, meaningId));
    } else {
      await this.db
        .update(meanings)
        .set({
          isVerified: false,
          verifiedBy: null,
          verifiedAt: null,
          needsReview: false,
          updatedBy: data.verifiedBy,
          updatedAt: data.verifiedAt,
        })
        .where(eq(meanings.id, meaningId));
    }
    await this.rollupWordVerifiedFromMeanings(existing.wordId);
    return { wordId: existing.wordId };
  }

  async setMeaningNeedsReview(
    meaningId: string,
    needsReview: boolean,
    actorId: string,
  ): Promise<{ wordId: string; changed: boolean } | null> {
    const [existing] = await this.db
      .select({
        id: meanings.id,
        wordId: meanings.wordId,
        needsReview: meanings.needsReview,
      })
      .from(meanings)
      .where(and(eq(meanings.id, meaningId), isNull(meanings.deletedAt)))
      .limit(1);
    if (!existing) return null;
    if (existing.needsReview === needsReview) {
      return { wordId: existing.wordId, changed: false };
    }
    const now = new Date();
    await this.db
      .update(meanings)
      .set({
        needsReview,
        updatedBy: actorId,
        updatedAt: now,
      })
      .where(eq(meanings.id, meaningId));
    return { wordId: existing.wordId, changed: true };
  }

  async findMeaningTrustState(meaningId: string): Promise<{
    meaningId: string;
    wordId: string;
    lemma: string;
    status: string;
    isVerified: boolean;
    needsReview: boolean;
    createdBy: string | null;
  } | null> {
    const [row] = await this.db
      .select({
        meaningId: meanings.id,
        wordId: meanings.wordId,
        lemma: words.lemma,
        status: meanings.status,
        isVerified: meanings.isVerified,
        needsReview: meanings.needsReview,
        createdBy: meanings.createdBy,
      })
      .from(meanings)
      .innerJoin(words, eq(words.id, meanings.wordId))
      .where(
        and(
          eq(meanings.id, meaningId),
          isNull(meanings.deletedAt),
          isNull(words.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    return {
      meaningId: row.meaningId,
      wordId: row.wordId,
      lemma: row.lemma,
      status: row.status,
      isVerified: row.isVerified,
      needsReview: row.needsReview,
      createdBy: row.createdBy,
    };
  }

  async rejectMeaningByCommunityVote(
    meaningId: string,
    actorId: string,
  ): Promise<{ wordId: string; wordRejected: boolean } | null> {
    const [existing] = await this.db
      .select({
        id: meanings.id,
        wordId: meanings.wordId,
        status: meanings.status,
      })
      .from(meanings)
      .where(and(eq(meanings.id, meaningId), isNull(meanings.deletedAt)))
      .limit(1);
    if (!existing) return null;
    if (existing.status !== 'published') {
      return { wordId: existing.wordId, wordRejected: false };
    }

    const now = new Date();
    await this.db
      .update(meanings)
      .set({
        status: 'rejected',
        isVerified: false,
        verifiedBy: null,
        verifiedAt: null,
        needsReview: false,
        updatedBy: actorId,
        updatedAt: now,
      })
      .where(eq(meanings.id, meaningId));

    const remaining = await this.db
      .select({ id: meanings.id })
      .from(meanings)
      .where(
        and(
          eq(meanings.wordId, existing.wordId),
          eq(meanings.status, 'published'),
          isNull(meanings.deletedAt),
        ),
      )
      .limit(1);

    let wordRejected = false;
    if (remaining.length === 0) {
      await this.db
        .update(words)
        .set({
          status: 'rejected',
          isVerified: false,
          verifiedBy: null,
          verifiedAt: null,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(and(eq(words.id, existing.wordId), isNull(words.deletedAt)));
      wordRejected = true;
    } else {
      await this.rollupWordVerifiedFromMeanings(existing.wordId);
    }

    return { wordId: existing.wordId, wordRejected };
  }

  async rollupWordVerifiedFromMeanings(wordId: string): Promise<void> {
    const rows = await this.db
      .select({
        isVerified: meanings.isVerified,
        verifiedBy: meanings.verifiedBy,
        verifiedAt: meanings.verifiedAt,
      })
      .from(meanings)
      .where(
        and(
          eq(meanings.wordId, wordId),
          eq(meanings.status, 'published'),
          isNull(meanings.deletedAt),
        ),
      );
    if (rows.length === 0) {
      await this.db
        .update(words)
        .set({ isVerified: false, verifiedBy: null, verifiedAt: null })
        .where(and(eq(words.id, wordId), isNull(words.deletedAt)));
      return;
    }
    const allVerified = rows.every((r) => r.isVerified === true);
    if (!allVerified) {
      await this.db
        .update(words)
        .set({ isVerified: false, verifiedBy: null, verifiedAt: null })
        .where(and(eq(words.id, wordId), isNull(words.deletedAt)));
      return;
    }
    // Ambil atribusi dari makna dengan verified_at terbaru.
    let best = rows[0]!;
    for (const r of rows) {
      const a = best.verifiedAt?.getTime() ?? 0;
      const b = r.verifiedAt?.getTime() ?? 0;
      if (b >= a) best = r;
    }
    await this.db
      .update(words)
      .set({
        isVerified: true,
        verifiedBy: best.verifiedBy,
        verifiedAt: best.verifiedAt ?? new Date(),
      })
      .where(and(eq(words.id, wordId), isNull(words.deletedAt)));
  }

  async countPublishedMeanings(wordId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(meanings)
      .where(
        and(
          eq(meanings.wordId, wordId),
          eq(meanings.status, 'published'),
          isNull(meanings.deletedAt),
        ),
      );
    return row?.n ?? 0;
  }

  async verifyAllPublishedMeanings(
    wordId: string,
    actorId: string,
  ): Promise<number> {
    const now = new Date();
    const updated = await this.db
      .update(meanings)
      .set({
        isVerified: true,
        verifiedBy: actorId,
        verifiedAt: now,
        needsReview: false,
        updatedBy: actorId,
        updatedAt: now,
      })
      .where(
        and(
          eq(meanings.wordId, wordId),
          eq(meanings.status, 'published'),
          eq(meanings.isVerified, false),
          isNull(meanings.deletedAt),
        ),
      )
      .returning({ id: meanings.id });
    await this.rollupWordVerifiedFromMeanings(wordId);
    return updated.length;
  }

  async setPublished(
    id: string,
    data: { published: boolean; actorId: string },
  ): Promise<boolean> {
    const now = new Date();
    const updated = await this.db
      .update(words)
      .set(
        data.published
          ? {
              status: 'published',
              // isVerified mengikuti rollup makna; tidak auto-true agar lemma
              // tidak tayang tanpa makna verified (invariant trust-makna).
              updatedBy: data.actorId,
              updatedAt: now,
            }
          : {
              status: 'draft',
              isVerified: false,
              verifiedBy: null,
              verifiedAt: null,
              updatedBy: data.actorId,
              updatedAt: now,
            },
      )
      .where(and(eq(words.id, id), isNull(words.deletedAt)))
      .returning({ id: words.id });
    if (data.published && updated.length > 0) {
      await this.rollupWordVerifiedFromMeanings(id);
    }
    return updated.length > 0;
  }

  async publishOrMergeMeanings(
    id: string,
    actorId: string,
    opts?: { skipPublishIfNoTwin?: boolean },
  ): Promise<{ wordId: string; mergedIntoWordId: string | null } | null> {
    return this.db.transaction((tx) => publishOrMergeMeaningsInTx(tx, id, actorId, opts));
  }

  async listDuplicateGroups(): Promise<DuplicateWordGroup[]> {
    const keyRows = await this.db
      .select({
        lemmaKey: sql<string>`lower(trim(${words.lemma}))`,
        languageId: words.languageId,
      })
      .from(words)
      .where(isNull(words.deletedAt))
      .groupBy(sql`lower(trim(${words.lemma}))`, words.languageId)
      .having(sql`count(*) > 1`);

    if (keyRows.length === 0) return [];

    const allActive = await this.db
      .select({
        id: words.id,
        lemma: words.lemma,
        languageId: words.languageId,
        languageCode: languages.code,
        wordType: words.wordType,
        status: words.status,
        isVerified: words.isVerified,
        createdAt: words.createdAt,
      })
      .from(words)
      .innerJoin(languages, eq(words.languageId, languages.id))
      .where(isNull(words.deletedAt));

    const keySet = new Set(keyRows.map((k) => `${k.languageId}\0${k.lemmaKey}`));
    const grouped = new Map<string, DuplicateWordItem[]>();

    for (const row of allActive) {
      const key = `${row.languageId}\0${row.lemma.trim().toLowerCase()}`;
      if (!keySet.has(key)) continue;
      const list = grouped.get(key) ?? [];
      list.push({
        id: row.id,
        lemma: row.lemma,
        languageId: row.languageId,
        languageCode: row.languageCode,
        wordType: row.wordType as DuplicateWordItem['wordType'],
        status: row.status as WordStatus,
        isVerified: row.isVerified,
        meaningsCount: 0,
        createdAt: row.createdAt,
      });
      grouped.set(key, list);
    }

    const wordIds = [...grouped.values()].flat().map((i) => i.id);
    const countRows =
      wordIds.length === 0
        ? []
        : await this.db
            .select({
              wordId: meanings.wordId,
              n: sql<number>`count(*)`,
            })
            .from(meanings)
            .where(and(inArray(meanings.wordId, wordIds), isNull(meanings.deletedAt)))
            .groupBy(meanings.wordId);
    const countByWord = new Map(countRows.map((r) => [r.wordId, Number(r.n)]));

    const groups: DuplicateWordGroup[] = [];
    for (const items of grouped.values()) {
      if (items.length < 2) continue;
      for (const item of items) {
        item.meaningsCount = countByWord.get(item.id) ?? 0;
      }
      items.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      groups.push({
        lemma: items[0].lemma,
        languageId: items[0].languageId,
        languageCode: items[0].languageCode,
        items,
      });
    }

    groups.sort((a, b) => a.lemma.localeCompare(b.lemma, 'id'));
    return groups;
  }

  async mergeDuplicateWords(
    keepWordId: string,
    mergeWordIds: string[],
    actorId: string,
  ): Promise<{ keepWordId: string; mergedWordIds: string[] }> {
    return this.db.transaction((tx) =>
      mergeDuplicateWordsInTx(tx, keepWordId, mergeWordIds, actorId),
    );
  }

  async mergeWordEntries(
    keepWordId: string,
    mergeWordIds: string[],
    actorId: string,
    options: MergeWordEntriesOptions,
  ): Promise<{ keepWordId: string; mergedWordIds: string[] }> {
    return this.db.transaction((tx) =>
      mergeWordEntriesInTx(tx, keepWordId, mergeWordIds, actorId, options),
    );
  }

  async listCommaSplitCandidates(): Promise<CommaSplitCandidates> {
    return listCommaSplitCandidatesInDb(this.db);
  }

  async applyCommaSplitLemma(
    wordId: string,
    parts: string[],
    overrides: LemmaSplitMeaningOverride[] | undefined,
    actorId: string,
  ): Promise<LemmaSplitResult> {
    return this.db.transaction((tx) =>
      applyCommaSplitLemmaInTx(tx, wordId, parts, overrides, actorId),
    );
  }

  async applyCommaSplitTranslation(
    meaningTranslationId: string,
    parts: string[],
    actorId: string,
  ): Promise<{ wordId: string; meaningIds: string[] }> {
    return this.db.transaction((tx) =>
      applyCommaSplitTranslationInTx(tx, meaningTranslationId, parts, actorId),
    );
  }

  async markLemmaAllowsComma(wordId: string, actorId: string): Promise<boolean> {
    const updated = await this.db
      .update(words)
      .set({
        lemmaAllowsComma: true,
        updatedBy: actorId,
        updatedAt: new Date(),
      })
      .where(and(eq(words.id, wordId), isNull(words.deletedAt)))
      .returning({ id: words.id });
    return updated.length > 0;
  }

  async markTranslationAllowsComma(
    meaningTranslationId: string,
    actorId: string,
  ): Promise<boolean> {
    const updated = await this.db
      .update(meaningTranslations)
      .set({
        translationAllowsComma: true,
        updatedBy: actorId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(meaningTranslations.id, meaningTranslationId),
          isNull(meaningTranslations.deletedAt),
        ),
      )
      .returning({ id: meaningTranslations.id });
    return updated.length > 0;
  }

  async findMeaningById(
    meaningId: string,
  ): Promise<{ id: string; wordId: string; definition: string } | null> {
    const [row] = await this.db
      .select({ id: meanings.id, wordId: meanings.wordId, definition: meanings.definition })
      .from(meanings)
      .where(and(eq(meanings.id, meaningId), isNull(meanings.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  async countLiveMeanings(wordId: string): Promise<number> {
    const rows = await this.db
      .select({ id: meanings.id })
      .from(meanings)
      .where(and(eq(meanings.wordId, wordId), isNull(meanings.deletedAt)));
    return rows.length;
  }

  async softDeleteMeaning(
    wordId: string,
    meaningId: string,
    actorId: string,
  ): Promise<{ id: string; definition: string } | null> {
    const now = new Date();
    const [row] = await this.db
      .update(meanings)
      .set({ deletedAt: now, deletedBy: actorId, updatedAt: now, updatedBy: actorId })
      .where(
        and(
          eq(meanings.id, meaningId),
          eq(meanings.wordId, wordId),
          isNull(meanings.deletedAt),
        ),
      )
      .returning({ id: meanings.id, definition: meanings.definition });
    return row ?? null;
  }

  async addPronunciation(
    wordId: string,
    data: {
      dialectId?: string | null;
      notation: string;
      value: string;
      audioUrl?: string | null;
      speakerName?: string | null;
      notes?: string | null;
      status: ChildStatus;
      isVerified: boolean;
    },
    actorId: string,
  ): Promise<PronunciationMedia> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(pronunciations)
          .values({
            wordId,
            dialectId: data.dialectId ?? null,
            notation: data.notation,
            value: data.value,
            audioUrl: data.audioUrl ?? null,
            speakerName: data.speakerName ?? null,
            notes: data.notes ?? null,
            status: data.status,
            isVerified: data.isVerified,
            createdBy: actorId,
          })
          .returning();
        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'pronunciation',
          entityId: row.id,
          action: 'create',
          status: contributionStatusOf(data.status, data.isVerified),
        });
        return toPronunciation(row);
      });
    } catch (err) {
      mapMediaViolation(err, 'value');
      throw err;
    }
  }

  async addWordImage(
    wordId: string,
    data: {
      url: string;
      providerFileId: string;
      provider: string;
      sha?: string | null;
      altText?: string | null;
      isPrimary: boolean;
      contentWarnings?: ImageContentWarning[];
      attribution?: WordImageAttribution | null;
      status: ChildStatus;
      isVerified: boolean;
      sourceType?: string | null;
      sourceReference?: string | null;
    },
    actorId: string,
  ): Promise<WordImageMedia> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(wordImages)
          .values({
            wordId,
            provider: data.provider,
            providerFileId: data.providerFileId,
            sha: data.sha ?? null,
            url: data.url,
            altText: data.altText ?? null,
            isPrimary: data.isPrimary,
            contentWarnings: data.contentWarnings ?? [],
            attribution: data.attribution ?? null,
            status: data.status,
            isVerified: data.isVerified,
            sourceType: data.sourceType ?? null,
            sourceReference: data.sourceReference ?? null,
            createdBy: actorId,
          })
          .returning();
        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'word_image',
          entityId: row.id,
          action: 'create',
          status: contributionStatusOf(data.status, data.isVerified),
        });
        return toWordImage(row);
      });
    } catch (err) {
      mapMediaViolation(err, 'provider_file_id');
      throw err;
    }
  }

  async findWordImageBySource(
    wordId: string,
    sourceType: string,
    sourceReference: string,
  ): Promise<WordImageMedia | null> {
    const [row] = await this.db
      .select()
      .from(wordImages)
      .where(
        and(
          eq(wordImages.wordId, wordId),
          eq(wordImages.sourceType, sourceType),
          eq(wordImages.sourceReference, sourceReference),
          isNull(wordImages.deletedAt),
        ),
      )
      .limit(1);
    return row ? toWordImage(row) : null;
  }

  async softDeleteWordImagesFromJinye(
    jinyeId: string,
    opts: { onlyUnverified: boolean },
  ): Promise<WordImageMedia[]> {
    const rows = await this.db
      .update(wordImages)
      .set({ deletedAt: new Date(), isPrimary: false, isVerified: false, status: 'rejected' })
      .where(
        and(
          eq(wordImages.sourceType, 'jinye'),
          like(wordImages.sourceReference, `${jinyeId}:%`),
          isNull(wordImages.deletedAt),
          ...(opts.onlyUnverified ? [eq(wordImages.isVerified, false)] : []),
        ),
      )
      .returning();
    return rows.map(toWordImage);
  }

  async setWordImageContentWarnings(
    id: string,
    contentWarnings: ImageContentWarning[],
  ): Promise<WordImageMedia | null> {
    const [row] = await this.db
      .update(wordImages)
      .set({ contentWarnings })
      .where(and(eq(wordImages.id, id), isNull(wordImages.deletedAt)))
      .returning();
    return row ? toWordImage(row) : null;
  }

  async listWordImages(wordId: string): Promise<WordImageMedia[]> {
    const rows = await this.db
      .select()
      .from(wordImages)
      .where(and(eq(wordImages.wordId, wordId), isNull(wordImages.deletedAt)));
    return rows.map(toWordImage);
  }

  async listStagingWordImages(wordId: string): Promise<WordImageMedia[]> {
    const rows = await this.db
      .select()
      .from(wordImages)
      .where(
        and(
          eq(wordImages.wordId, wordId),
          eq(wordImages.provider, 'imagekit'),
          eq(wordImages.isVerified, false),
          isNull(wordImages.deletedAt),
        ),
      );
    return rows.map(toWordImage);
  }

  async findWordImageById(id: string): Promise<WordImageMedia | null> {
    const [row] = await this.db
      .select()
      .from(wordImages)
      .where(and(eq(wordImages.id, id), isNull(wordImages.deletedAt)))
      .limit(1);
    return row ? toWordImage(row) : null;
  }

  async applyPromotedWordImage(
    id: string,
    data: { url: string; provider: string; providerFileId: string; sha: string },
  ): Promise<void> {
    await this.db
      .update(wordImages)
      .set({
        url: data.url,
        provider: data.provider,
        providerFileId: data.providerFileId,
        sha: data.sha,
      })
      .where(and(eq(wordImages.id, id), isNull(wordImages.deletedAt)));
  }

  async softDeleteWordImages(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const now = new Date();
    await this.db
      .update(wordImages)
      .set({ deletedAt: now, isPrimary: false, isVerified: false })
      .where(and(inArray(wordImages.id, ids), isNull(wordImages.deletedAt)));
  }

  async addWordAudio(
    wordId: string,
    data: {
      exampleId?: string | null;
      dialectId?: string | null;
      provider: string;
      providerFileId: string;
      sha: string | null;
      url: string;
      mimeType: string;
      fileSize: number;
      durationMs?: number | null;
      speakerName?: string | null;
      speakerConsent: boolean;
      isPrimary: boolean;
      status: ChildStatus;
      isVerified: boolean;
    },
    actorId: string,
  ): Promise<WordAudioMedia> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(wordAudios)
          .values({
            wordId,
            exampleId: data.exampleId ?? null,
            dialectId: data.dialectId ?? null,
            provider: data.provider,
            providerFileId: data.providerFileId,
            sha: data.sha,
            url: data.url,
            mimeType: data.mimeType,
            fileSize: data.fileSize,
            durationMs: data.durationMs ?? null,
            speakerName: data.speakerName ?? null,
            speakerConsent: data.speakerConsent,
            isPrimary: data.isPrimary,
            status: data.status,
            isVerified: data.isVerified,
            createdBy: actorId,
          })
          .returning();
        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'word_audio',
          entityId: row.id,
          action: 'create',
          status: contributionStatusOf(data.status, data.isVerified),
        });
        return toWordAudio(row);
      });
    } catch (err) {
      mapMediaViolation(err, 'provider_file_id');
      throw err;
    }
  }

  async softDeleteWordAudio(wordId: string, audioId: string): Promise<WordAudioMedia | null> {
    const [existing] = await this.db
      .select()
      .from(wordAudios)
      .where(
        and(
          eq(wordAudios.id, audioId),
          eq(wordAudios.wordId, wordId),
          isNull(wordAudios.deletedAt),
        ),
      )
      .limit(1);
    if (!existing) return null;

    const [row] = await this.db
      .update(wordAudios)
      .set({ deletedAt: new Date() })
      .where(eq(wordAudios.id, audioId))
      .returning();
    return row ? toWordAudio(row) : null;
  }

  async countWordAudios(wordId: string, exampleId?: string | null): Promise<number> {
    const exampleFilter =
      exampleId == null || exampleId === undefined
        ? isNull(wordAudios.exampleId)
        : eq(wordAudios.exampleId, exampleId);
    const rows = await this.db
      .select({ id: wordAudios.id })
      .from(wordAudios)
      .where(and(eq(wordAudios.wordId, wordId), isNull(wordAudios.deletedAt), exampleFilter));
    return rows.length;
  }

  async findExampleWithWord(
    exampleId: string,
  ): Promise<{ id: string; meaningId: string; wordId: string } | null> {
    const [row] = await this.db
      .select({
        id: examples.id,
        meaningId: examples.meaningId,
        wordId: meanings.wordId,
      })
      .from(examples)
      .innerJoin(meanings, eq(meanings.id, examples.meaningId))
      .where(and(eq(examples.id, exampleId), isNull(examples.deletedAt), isNull(meanings.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  async findExampleById(exampleId: string): Promise<ExampleMedia | null> {
    const [row] = await this.db
      .select()
      .from(examples)
      .where(and(eq(examples.id, exampleId), isNull(examples.deletedAt)))
      .limit(1);
    return row ? toExample(row) : null;
  }

  async applyExampleTargetSentence(
    exampleId: string,
    data: { targetSentence: string; targetLanguageId: string },
    actorId: string,
  ): Promise<ExampleMedia | null> {
    const now = new Date();
    const [row] = await this.db
      .update(examples)
      .set({
        targetSentence: data.targetSentence,
        targetLanguageId: data.targetLanguageId,
        updatedBy: actorId,
        updatedAt: now,
      })
      .where(and(eq(examples.id, exampleId), isNull(examples.deletedAt)))
      .returning();
    return row ? toExample(row) : null;
  }

  /** #244: contoh milik actor + status - dasar edit pending. */
  async findExampleForOwner(exampleId: string, actorId: string): Promise<(ExampleMedia & { wordId: string }) | null> {
    const [row] = await this.db
      .select({ ex: examples, wordId: meanings.wordId })
      .from(examples)
      .innerJoin(meanings, eq(meanings.id, examples.meaningId))
      .where(
        and(
          eq(examples.id, exampleId),
          eq(examples.createdBy, actorId),
          isNull(examples.deletedAt),
          isNull(meanings.deletedAt),
        ),
      )
      .limit(1);
    return row ? { ...toExample(row.ex), wordId: row.wordId } : null;
  }

  /** #244: edit in-place konten contoh pending milik sendiri (race guard status). */
  async updateExampleContent(
    exampleId: string,
    actorId: string,
    data: {
      sourceSentence: string;
      targetSentence?: string | null;
      sourceType?: string | null;
      notes?: string | null;
    },
  ): Promise<ExampleMedia | null> {
    const now = new Date();
    const [row] = await this.db
      .update(examples)
      .set({
        sourceSentence: data.sourceSentence,
        targetSentence: data.targetSentence ?? null,
        ...(data.sourceType !== undefined ? { sourceType: data.sourceType } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        updatedBy: actorId,
        updatedAt: now,
      })
      .where(
        and(
          eq(examples.id, exampleId),
          eq(examples.createdBy, actorId),
          eq(examples.status, 'pending_review'),
          isNull(examples.deletedAt),
        ),
      )
      .returning();
    return row ? toExample(row) : null;
  }

  /** #244: contoh pending milik actor untuk kata - overlay edit di detail lemma. */
  async findPendingExamplesForWord(
    wordId: string,
    actorId: string,
  ): Promise<ExampleMedia[]> {
    const rows = await this.db
      .select({ ex: examples, meaningId: meanings.id })
      .from(examples)
      .innerJoin(meanings, eq(meanings.id, examples.meaningId))
      .where(
        and(
          eq(meanings.wordId, wordId),
          eq(examples.createdBy, actorId),
          eq(examples.status, 'pending_review'),
          isNull(examples.deletedAt),
          isNull(meanings.deletedAt),
        ),
      );
    return rows.map((r) => toExample(r.ex));
  }

  /** #133: owner kata induk media anak - satu JOIN, bukan dua query berurutan. */
  async findWordOwnerByChild(
    entityType: 'example' | 'word_audio',
    entityId: string,
  ): Promise<{ wordId: string; lemma: string; ownerUserId: string | null } | null> {
    const columns = {
      wordId: words.id,
      lemma: words.lemma,
      ownerUserId: words.createdBy,
    };
    const [row] =
      entityType === 'example'
        ? await this.db
            .select(columns)
            .from(examples)
            .innerJoin(meanings, eq(meanings.id, examples.meaningId))
            .innerJoin(words, eq(words.id, meanings.wordId))
            .where(
              and(
                eq(examples.id, entityId),
                isNull(examples.deletedAt),
                isNull(meanings.deletedAt),
                isNull(words.deletedAt),
              ),
            )
            .limit(1)
        : await this.db
            .select(columns)
            .from(wordAudios)
            .innerJoin(words, eq(words.id, wordAudios.wordId))
            .where(
              and(eq(wordAudios.id, entityId), isNull(wordAudios.deletedAt), isNull(words.deletedAt)),
            )
            .limit(1);
    return row ?? null;
  }

  async findDialectCode(dialectId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ code: dialects.code })
      .from(dialects)
      .where(and(eq(dialects.id, dialectId), isNull(dialects.deletedAt)))
      .limit(1);
    return row?.code ?? null;
  }

  async addExample(
    meaningId: string,
    data: {
      sourceLanguageId: string;
      sourceSentence: string;
      targetLanguageId?: string | null;
      targetSentence?: string | null;
      sourceType?: string | null;
      sourceReference?: string | null;
      notes?: string | null;
      status: ChildStatus;
      isVerified: boolean;
    },
    actorId: string,
  ): Promise<ExampleMedia> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(examples)
          .values({
            meaningId,
            sourceLanguageId: data.sourceLanguageId,
            sourceSentence: data.sourceSentence,
            targetLanguageId: data.targetLanguageId ?? null,
            targetSentence: data.targetSentence ?? null,
            sourceType: data.sourceType ?? null,
            sourceReference: data.sourceReference ?? null,
            notes: data.notes ?? null,
            status: data.status,
            isVerified: data.isVerified,
            createdBy: actorId,
          })
          .returning();
        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'example',
          entityId: row.id,
          action: 'create',
          status: contributionStatusOf(data.status, data.isVerified),
        });
        return toExample(row);
      });
    } catch (err) {
      mapMediaViolation(err, '');
      throw err;
    }
  }

  async cancelPendingExamplesFromJinye(jinyeId: string): Promise<number> {
    const now = new Date();
    const rows = await this.db
      .update(examples)
      .set({
        status: 'rejected',
        deletedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(examples.sourceType, 'jinye'),
          eq(examples.sourceReference, jinyeId),
          eq(examples.status, 'pending_review'),
          isNull(examples.deletedAt),
        ),
      )
      .returning({ id: examples.id });
    return rows.length;
  }

  async findFirstMeaningId(wordId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: meanings.id })
      .from(meanings)
      .where(and(eq(meanings.wordId, wordId), isNull(meanings.deletedAt)))
      .orderBy(asc(meanings.orderIndex), asc(meanings.id))
      .limit(1);
    return row?.id ?? null;
  }

  async addMeaning(
    wordId: string,
    data: {
      wordClassId?: string | null;
      definition: string;
      isHaveDefinition?: boolean;
      isHaveTranslation?: boolean;
      meaningSource?: 'manual' | 'kbbi' | 'kbbi_edited';
      translations: { languageId: string; translationText: string; translationType: string }[];
      status: ChildStatus | 'draft';
      isVerified: boolean;
    },
    actorId: string,
  ): Promise<MeaningMedia> {
    try {
      return await this.db.transaction(async (tx) => {
        // Urut setelah makna terakhir - kontribusi definisi tidak menimpa
        // urutan makna yang sudah ada.
        const [last] = await tx
          .select({ maxOrder: sql<number>`coalesce(max(${meanings.orderIndex}), 0)`.mapWith(Number) })
          .from(meanings)
          .where(and(eq(meanings.wordId, wordId), isNull(meanings.deletedAt)));

        const [row] = await tx
          .insert(meanings)
          .values({
            wordId,
            wordClassId: data.wordClassId ?? null,
            definition: data.definition,
            isHaveDefinition: data.isHaveDefinition ?? true,
            isHaveTranslation: data.isHaveTranslation ?? data.translations.length > 0,
            meaningSource: data.meaningSource ?? 'manual',
            orderIndex: (last?.maxOrder ?? 0) + 1,
            status: data.status,
            isVerified: data.isVerified,
            createdBy: actorId,
            dedupeKey: meaningDedupeKey({
              definition: data.definition,
              translations: data.translations,
              wordClassId: data.wordClassId ?? null,
            }),
          })
          .returning();

        if (data.translations.length > 0) {
          await tx.insert(meaningTranslations).values(
            data.translations.map((t) => ({
              meaningId: row.id,
              languageId: t.languageId,
              translationText: t.translationText,
              translationType: t.translationType,
              createdBy: actorId,
            })),
          );
        }

        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'meaning',
          entityId: row.id,
          action: 'create',
          status: contributionStatusOf(data.status, data.isVerified),
        });

        return {
          id: row.id,
          wordId: row.wordId,
          wordClassId: row.wordClassId,
          definition: row.definition,
          orderIndex: row.orderIndex,
          status: row.status as ChildStatus,
          isVerified: row.isVerified,
          isCorrected: row.isCorrected,
        };
      });
    } catch (err) {
      if (isUniqueViolationOn(err, 'meanings_word_dedupe_key')) {
        const key = meaningDedupeKey({
          definition: data.definition,
          translations: data.translations,
          wordClassId: data.wordClassId ?? null,
        });
        if (key) {
          const match = await this.findMeaningByDedupeKey(wordId, key);
          if (match) throwDuplicateMeaningConflict(match);
        }
        throw new ConflictError(
          'DUPLICATE_MEANING',
          'Kata dan makna ini sudah ada di kamus. Pilih dukunganmu agar tercatat di riwayat perubahan.',
        );
      }
      mapMediaViolation(err, '');
      throw err;
    }
  }

  async addVariant(
    wordId: string,
    data: { form: string; variantType?: string; notes?: string | null },
    actorId: string,
  ): Promise<{ id: string; form: string; variantType: string }> {
    try {
      const [row] = await this.db
        .insert(wordVariants)
        .values({
          wordId,
          form: data.form.trim(),
          variantType: data.variantType ?? 'alternative',
          notes: data.notes ?? null,
          createdBy: actorId,
        })
        .returning();
      return { id: row.id, form: row.form, variantType: row.variantType };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError(
          'WORD_VARIANT_CONFLICT',
          'Variasi penulisan ini sudah ada pada kata tersebut',
        );
      }
      mapMediaViolation(err, 'form');
      throw err;
    }
  }

  async createSynonymWord(
    targetWordId: string,
    lemma: string,
    actorId: string,
    opts?: { searchMissId?: string | null },
  ): Promise<{ id: string; lemma: string }> {
    const detail = await this.findDetailById(targetWordId, { includeAllStatuses: true });
    if (!detail || detail.status !== 'published') {
      throw new ValidationError([
        { field: 'word_id', message: 'Kata target harus published dan masih ada' },
      ]);
    }
    if (detail.meanings.length === 0) {
      throw new ValidationError([
        { field: 'word_id', message: 'Kata target belum punya makna untuk diwariskan' },
      ]);
    }

    const trimmed = normalizeLemma(lemma);
    if (!trimmed) {
      throw new ValidationError([{ field: 'lemma', message: 'Lemma wajib diisi' }]);
    }
    if (await this.findDuplicate(detail.languageId, trimmed)) {
      throw new ConflictError(
        'WORD_LEMMA_CONFLICT',
        'Lemma ini sudah dipakai kata lain di bahasa yang sama',
      );
    }

    try {
      return await this.db.transaction(async (tx) => {
        const [wordRow] = await tx
          .insert(words)
          .values({
            languageId: detail.languageId,
            lemma: trimmed,
            notes: `Sinonim dari ${detail.lemma}`,
            wordType: detail.wordType,
            usageLabels: detail.usageLabels ?? [],
            status: 'published',
            isVerified: true,
            verifiedBy: actorId,
            verifiedAt: new Date(),
            createdBy: actorId,
          })
          .returning();
        const newId = wordRow.id;

        for (const [idx, m] of detail.meanings.entries()) {
          const [meaningRow] = await tx
            .insert(meanings)
            .values({
              wordId: newId,
              wordClassId: m.wordClass?.id ?? null,
              inheritedFromMeaningId: m.id,
              definition: m.definition,
              isHaveDefinition: m.isHaveDefinition,
              isHaveTranslation: m.isHaveTranslation,
              meaningSource: m.meaningSource ?? 'manual',
              orderIndex: idx,
              notes: m.notes,
              createdBy: actorId,
            })
            .returning();
          if (m.translations.length > 0) {
            await tx.insert(meaningTranslations).values(
              m.translations.map((t) => ({
                meaningId: meaningRow.id,
                languageId: t.languageId,
                translationText: t.translationText,
                translationType: t.translationType,
              })),
            );
          }
        }

        // sinonim dua arah supaya detail kedua kata saling menampilkan
        await tx.insert(lexicalRelations).values([
          {
            sourceWordId: newId,
            targetWordId: targetWordId,
            relationType: 'synonym',
            status: 'published',
            isVerified: true,
            createdBy: actorId,
          },
          {
            sourceWordId: targetWordId,
            targetWordId: newId,
            relationType: 'synonym',
            status: 'published',
            isVerified: true,
            createdBy: actorId,
          },
        ]);

        await tx.insert(contributions).values({
          userId: actorId,
          entityType: 'word',
          entityId: newId,
          action: 'create',
          status: 'approved',
          ...(opts?.searchMissId ? { searchMissId: opts.searchMissId } : {}),
        });

        return { id: newId, lemma: wordRow.lemma };
      });
    } catch (err) {
      if (err instanceof ConflictError || err instanceof ValidationError) throw err;
      if (isUniqueViolation(err)) {
        throw new ConflictError(
          'WORD_LEMMA_CONFLICT',
          'Lemma ini sudah dipakai kata lain di bahasa yang sama',
        );
      }
      mapMediaViolation(err, 'lemma');
      throw err;
    }
  }

  async addTranslation(
    wordId: string,
    data: { languageId: string; translationText: string; meaningId?: string },
    actorId: string,
  ): Promise<{ meaningId: string; languageId: string; translationText: string }> {
    let meaningId = data.meaningId;
    if (!meaningId) {
      const [first] = await this.db
        .select({ id: meanings.id })
        .from(meanings)
        .where(and(eq(meanings.wordId, wordId), isNull(meanings.deletedAt)))
        .orderBy(asc(meanings.orderIndex))
        .limit(1);
      if (!first) {
        throw new ValidationError([
          { field: 'word_id', message: 'Kata belum punya makna untuk menampung terjemahan' },
        ]);
      }
      meaningId = first.id;
    } else {
      const m = await this.findMeaningById(meaningId);
      if (!m || m.wordId !== wordId) {
        throw new ValidationError([
          { field: 'meaning_id', message: 'Makna tidak ditemukan pada kata tersebut' },
        ]);
      }
    }

    try {
      await this.db.insert(meaningTranslations).values({
        meaningId,
        languageId: data.languageId,
        translationText: data.translationText.trim(),
        translationType: 'direct',
        createdBy: actorId,
      });
      return {
        meaningId,
        languageId: data.languageId,
        translationText: data.translationText.trim(),
      };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError(
          'TRANSLATION_CONFLICT',
          'Terjemahan ini sudah ada pada makna tersebut',
        );
      }
      mapMediaViolation(err, 'translation_text');
      throw err;
    }
  }


  async findLemmaByIds(
    ids: readonly string[],
  ): Promise<Map<string, { lemma: string; status: string }>> {
    if (ids.length === 0) return new Map();
    const uniq = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
    const rows = await this.db
      .select({ id: words.id, lemma: words.lemma, status: words.status })
      .from(words)
      .where(and(inArray(words.id, uniq), isNull(words.deletedAt)));
    return new Map(rows.map((r) => [r.id, { lemma: r.lemma, status: r.status }]));
  }

  async findById(id: string): Promise<Word | null> {
    const [row] = await this.db
      .select()
      .from(words)
      .where(and(eq(words.id, id), isNull(words.deletedAt)))
      .limit(1);
    return row ? toWord(row) : null;
  }

  async findAuditSnapshotById(id: string): Promise<WordAuditSnapshot | null> {
    const [row] = await this.db
      .select({
        lemma: words.lemma,
        status: words.status,
        isVerified: words.isVerified,
      })
      .from(words)
      .where(and(eq(words.id, id), isNull(words.deletedAt)))
      .limit(1);
    if (!row) return null;
    return {
      lemma: row.lemma,
      status: row.status as WordStatus,
      isVerified: row.isVerified,
    };
  }

  async updateWithRelations(
    id: string,
    word: WordToSave,
    actorId: string,
    tx?: unknown,
    options?: { recordContribution?: boolean },
  ): Promise<Word | null> {
    const recordContribution = options?.recordContribution !== false;
    const run = async (tx: Tx): Promise<Word | null> => {
        // Update baris words
        const now = new Date();
        const [wordRow] = await tx
          .update(words)
          .set({
            languageId: word.languageId,
            lemma: normalizeLemma(word.lemma),
            lemmaAllowsComma: word.lemmaAllowsComma ?? false,
            notes: word.notes ?? null,
            wordType: word.wordType,
            usageLabels: word.usageLabels ?? [],
            status: word.status,
            isVerified: word.isVerified,
            isCorrected: word.isCorrected ?? false,
            updatedBy: actorId,
            updatedAt: now,
            verifiedBy: word.isVerified ? sql`COALESCE(${words.verifiedBy}, ${actorId})` : null,
            // PENTING: `sql` mentah MELALUI encoder `mode: 'timestamp'`, jadi
            // `Date` di dalamnya ter-bind sebagai epoch MILLISECONDS dan kolom
            // jadi year 50000-an - baris itu lalu mengikat permanen di atas
            // feed. #47: bind epoch SECONDS secara eksplisit, bukan Date.
            verifiedAt: word.isVerified
              ? sql`COALESCE(${words.verifiedAt}, ${Math.floor(now.getTime() / 1000)})`
              : null,
          })
          .where(and(eq(words.id, id), isNull(words.deletedAt)))
          .returning();
        if (!wordRow) return null;

        // Audio multi-take tidak ikut body PUT. Snapshot dulu, hapus SEBELUM
        // examples (FK example_id → examples, ON DELETE no action), lalu
        // sisipkan ulang dengan id yang sama setelah contoh baru ada.
        const audioSnapshots = await tx
          .select({
            id: wordAudios.id,
            wordId: wordAudios.wordId,
            exampleId: wordAudios.exampleId,
            dialectId: wordAudios.dialectId,
            provider: wordAudios.provider,
            providerFileId: wordAudios.providerFileId,
            sha: wordAudios.sha,
            url: wordAudios.url,
            mimeType: wordAudios.mimeType,
            fileSize: wordAudios.fileSize,
            durationMs: wordAudios.durationMs,
            speakerName: wordAudios.speakerName,
            isPrimary: wordAudios.isPrimary,
            status: wordAudios.status,
            isVerified: wordAudios.isVerified,
            isCorrected: wordAudios.isCorrected,
            createdBy: wordAudios.createdBy,
            createdAt: wordAudios.createdAt,
            sourceSentence: examples.sourceSentence,
          })
          .from(wordAudios)
          .leftJoin(examples, eq(wordAudios.exampleId, examples.id))
          .where(and(eq(wordAudios.wordId, id), isNull(wordAudios.deletedAt)));

        // Termasuk baris soft-delete: mereka tetap memegang FK ke examples.
        await tx.delete(wordAudios).where(eq(wordAudios.wordId, id));

        // Replace children: hapus lama (urutan FK-safe) lalu insert baru
        await tx.delete(examples).where(
          inArray(examples.meaningId, tx.select({ id: meanings.id }).from(meanings).where(eq(meanings.wordId, id)),
        ));
        await tx.delete(meaningTranslations).where(
          inArray(meaningTranslations.meaningId, tx.select({ id: meanings.id }).from(meanings).where(eq(meanings.wordId, id)),
        ));
        // Ringkasan vote makna (0101) memegang FK ke meanings - wajib dihapus
        // sebelum makna, kalau tidak edit kata yang sudah punya vote makna
        // gagal FK (400 "Referensi data tidak valid").
        await tx.delete(meaningVoteCounts).where(
          inArray(meaningVoteCounts.meaningId, tx.select({ id: meanings.id }).from(meanings).where(eq(meanings.wordId, id)),
        ));
        await tx.delete(meanings).where(eq(meanings.wordId, id));
        await tx.delete(wordCategories).where(eq(wordCategories.wordId, id));
        await tx.delete(lexicalRelations).where(eq(lexicalRelations.sourceWordId, id));
        await tx.delete(wordVariants).where(eq(wordVariants.wordId, id));
        // Form edit (console) tidak mengirim atribusi: pertahankan kredit lama
        // per (provider, provider_file_id) agar PUT full-replace tidak menghapusnya.
        const prevAttribution = new Map(
          (
            await tx
              .select({
                provider: wordImages.provider,
                providerFileId: wordImages.providerFileId,
                attribution: wordImages.attribution,
              })
              .from(wordImages)
              .where(eq(wordImages.wordId, id))
          ).map((r) => [`${r.provider}:${r.providerFileId}`, r.attribution]),
        );
        await tx.delete(wordImages).where(eq(wordImages.wordId, id));
        await tx.delete(pronunciations).where(eq(pronunciations.wordId, id));

        // Insert children baru (pola sama dengan saveWithRelations)
        const wordWithAttribution: WordToSave = {
          ...word,
          images: word.images?.map((img) => ({
            ...img,
            attribution:
              img.attribution ?? prevAttribution.get(`${img.provider}:${img.providerFileId}`) ?? null,
          })),
        };
        await this.insertChildren(tx, id, wordWithAttribution, actorId);
        await this.restoreWordAudios(tx, id, audioSnapshots);

        // Catat kontribusi update - kecuali jalur correct (recordContribution=false):
        // keputusan review sudah menutup antrean; insert di sini (apalagi
        // publish=false → pending) bikin ghost "update oleh verifikator".
        if (recordContribution) {
          await tx.insert(contributions).values({
            userId: actorId,
            entityType: 'word',
            entityId: id,
            action: 'update',
            status: contributionStatusOf(word.status, word.isVerified),
          });
        }

        return toWord(wordRow);
    };

    try {
      if (tx) return await run(tx as Tx);
      return await this.db.transaction(run);
    } catch (err) {
      if (isForeignKeyViolation(err)) {
        throw new ValidationError([
          { field: '', message: 'Referensi data tidak valid (data terkait mungkin sudah dihapus)' },
        ]);
      }
      if (isUniqueViolation(err)) {
        throw new ValidationError([
          { field: '', message: 'Data duplikat - kategori/terjemahan/gambar yang sama sudah dipakai' },
        ]);
      }
      throw err;
    }
  }

  async softDelete(id: string, actorId: string): Promise<boolean> {
    const updated = await this.db
      .update(words)
      .set({ deletedAt: new Date(), deletedBy: actorId })
      .where(and(eq(words.id, id), isNull(words.deletedAt)))
      .returning({ id: words.id });
    return updated.length > 0;
  }

  async softDeleteByImportSessionId(sessionId: string, actorId: string): Promise<number> {
    const updated = await this.db
      .update(words)
      .set({ deletedAt: new Date(), deletedBy: actorId })
      .where(
        and(eq(words.importSessionId, sessionId), isNull(words.deletedAt)),
      )
      .returning({ id: words.id });
    return updated.length;
  }

  async takedown(
    id: string,
    data: { actorId: string; reasonCode: string; note: string | null },
  ): Promise<boolean> {
    const now = new Date();
    const updated = await this.db
      .update(words)
      .set({
        status: 'taken_down',
        takedownReasonCode: data.reasonCode,
        takedownNote: data.note,
        takenDownBy: data.actorId,
        takenDownAt: now,
        updatedBy: data.actorId,
        updatedAt: now,
      })
      .where(and(eq(words.id, id), eq(words.status, 'published'), isNull(words.deletedAt)))
      .returning({ id: words.id });
    return updated.length > 0;
  }

  async updateUsageLabels(id: string, usageLabels: UsageLabel[]): Promise<boolean> {
    const [row] = await this.db
      .update(words)
      .set({ usageLabels })
      .where(and(eq(words.id, id), isNull(words.deletedAt)))
      .returning({ id: words.id });
    return row !== undefined;
  }

  async restore(id: string, actorId: string): Promise<boolean> {
    const now = new Date();
    const updated = await this.db
      .update(words)
      .set({
        status: 'published',
        takedownReasonCode: null,
        takedownNote: null,
        takenDownBy: null,
        takenDownAt: null,
        updatedBy: actorId,
        updatedAt: now,
      })
      .where(and(eq(words.id, id), eq(words.status, 'taken_down'), isNull(words.deletedAt)))
      .returning({ id: words.id });
    return updated.length > 0;
  }

  /**
   * Tulis ulang audio yang di-snapshot sebelum replace anak.
   * Lemma (example_id null) tetap. Audio contoh hanya kembali jika kalimat
   * yang sama masih ada di contoh baru - id baris audio tidak berubah.
   */
  private async restoreWordAudios(
    tx: Tx,
    wordId: string,
    snapshots: {
      id: string;
      wordId: string;
      exampleId: string | null;
      dialectId: string | null;
      provider: string;
      providerFileId: string;
      sha: string | null;
      url: string;
      mimeType: string;
      fileSize: number;
      durationMs: number | null;
      speakerName: string | null;
      isPrimary: boolean;
      status: string;
      isVerified: boolean;
      isCorrected: boolean;
      createdBy: string | null;
      createdAt: Date;
      sourceSentence: string | null;
    }[],
  ): Promise<void> {
    if (snapshots.length === 0) return;

    const newExamples = await tx
      .select({ id: examples.id, sourceSentence: examples.sourceSentence })
      .from(examples)
      .innerJoin(meanings, eq(examples.meaningId, meanings.id))
      .where(eq(meanings.wordId, wordId));

    const exampleIdBySentence = new Map<string, string>();
    for (const ex of newExamples) {
      const key = ex.sourceSentence.trim();
      if (key && !exampleIdBySentence.has(key)) exampleIdBySentence.set(key, ex.id);
    }

    const rows = [];
    for (const snap of snapshots) {
      let exampleId: string | null = null;
      if (snap.exampleId) {
        const key = snap.sourceSentence?.trim() ?? '';
        const nextId = key ? exampleIdBySentence.get(key) : undefined;
        if (!nextId) continue;
        exampleId = nextId;
      }
      rows.push({
        id: snap.id,
        wordId: snap.wordId,
        exampleId,
        dialectId: snap.dialectId,
        provider: snap.provider,
        providerFileId: snap.providerFileId,
        sha: snap.sha,
        url: snap.url,
        mimeType: snap.mimeType,
        fileSize: snap.fileSize,
        durationMs: snap.durationMs,
        speakerName: snap.speakerName,
        isPrimary: snap.isPrimary,
        status: snap.status,
        isVerified: snap.isVerified,
        isCorrected: snap.isCorrected,
        createdBy: snap.createdBy,
        createdAt: snap.createdAt,
      });
    }
    if (rows.length > 0) await tx.insert(wordAudios).values(rows);
  }

  // Helper: insert children untuk save & update (dipakai bersama)
  // opts.inheritedFrom = index makna → id makna INDUK (kolom provenance,
  // 04 - sinonim inline); opts.meaningIdsOut = kumpulan id makna sesuai
  // urutan array (dipakai induk utk memetakan provenance).
  private async insertChildren(
    tx: Tx,
    wordId: string,
    word: WordToSave,
    actorId: string,
    opts?: { inheritedFrom?: Record<number, string>; meaningIdsOut?: string[] },
  ): Promise<void> {
    // Pre-generate ULID makna di Node → satu INSERT multi-row + translations/
    // examples tanpa loop RETURNING (hemat N round-trip di dalam tx Workers).
    const meaningIdByIndex = word.meanings.map(() => generateId());
    // Duplikat makna (beda kapital / sama persis) dijatuhkan supaya tidak
    // tayang "asin, asin, asin" (#174). Indeks duplikat menumpang id makna
    // pertama yang sama agar contoh & provenance tetap sejajar.
    const { firstIndex, isDuplicate } = mapDuplicateMeaningIndexes(word.meanings);
    const uniqueIndexes = word.meanings.map((_, i) => i).filter((i) => !isDuplicate[i]);
    opts?.meaningIdsOut?.push(...firstIndex.map((first) => meaningIdByIndex[first]));

    if (uniqueIndexes.length > 0) {
      await tx.insert(meanings).values(
        uniqueIndexes.map((index) => {
          const meaning = word.meanings[index];
          return {
            id: meaningIdByIndex[index],
            wordId,
            wordClassId: meaning.wordClassId,
            inheritedFromMeaningId: opts?.inheritedFrom?.[index] ?? null,
            definition: meaning.definition,
            isHaveDefinition: meaning.isHaveDefinition ?? true,
            isHaveTranslation: meaning.isHaveTranslation ?? meaning.translations.length > 0,
            meaningSource: meaning.meaningSource ?? 'manual',
            orderIndex: meaning.orderIndex,
            status: childStatusOf(word.status),
            isVerified: word.isVerified,
            createdBy: actorId,
            dedupeKey: meaningDedupeKey({
              definition: meaning.definition,
              translations: meaning.translations,
              wordClassId: meaning.wordClassId,
            }),
          };
        }),
      );

      const translationValues = word.meanings.flatMap((meaning, index) =>
        isDuplicate[index]
          ? []
          : meaning.translations.map((t) => ({
              meaningId: meaningIdByIndex[index],
              languageId: t.languageId,
              translationText: t.translationText,
              translationType: t.translationType,
              translationAllowsComma: t.translationAllowsComma ?? false,
              createdBy: actorId,
            })),
      );
      if (translationValues.length > 0) {
        await tx.insert(meaningTranslations).values(translationValues);
      }

      // Contoh dari makna duplikat ditempel ke makna yang bertahan (bukan
      // dibuang) - teks contoh tetap milik pengirimnya.
      const exampleValues = word.meanings.flatMap((meaning, index) =>
        (meaning.examples ?? []).map((e) => ({
          meaningId: meaningIdByIndex[firstIndex[index]],
          sourceLanguageId: e.sourceLanguageId,
          sourceSentence: e.sourceSentence,
          targetLanguageId: e.targetLanguageId ?? null,
          targetSentence: e.targetSentence ?? null,
          sourceType: e.sourceType ?? null,
          status: childStatusOf(word.status),
          isVerified: word.isVerified,
          createdBy: actorId,
        })),
      );
      if (exampleValues.length > 0) {
        await tx.insert(examples).values(exampleValues);
      }
    }

    if (word.categoryIds.length > 0) {
      await tx.insert(wordCategories).values(word.categoryIds.map((categoryId) => ({ wordId, categoryId })));
    }
    // Hanya link ke kata existing (Form A). Kata inline (Form B) relasinya
    // dibuat terpisah di saveWithInlineRelations (source=induk → target=inline).
    const linkRels = word.relatedWords.filter(
      (rel): rel is Extract<CreateWordRelatedDto, { wordId: string }> => 'wordId' in rel,
    );
    if (linkRels.length > 0) {
      await tx.insert(lexicalRelations).values(
        linkRels.map((rel) => ({
          sourceWordId: wordId,
          targetWordId: rel.wordId,
          relationType: rel.relationType,
          // PRD relasi-lemma: relasi pada kata non-published ikut pending
          status: word.status === 'published' ? 'published' : 'pending_review',
          isVerified: word.isVerified,
          createdBy: actorId,
        })),
      );
    }
    if (word.variants && word.variants.length > 0) {
      await tx.insert(wordVariants).values(
        word.variants.map((v) => ({
          wordId,
          form: v.form,
          variantType: v.variantType,
          affixType: v.affixType ?? null,
          affixValue: v.affixValue ?? null,
          dialectId: v.dialectId ?? null,
          notes: v.notes ?? null,
          createdBy: actorId,
        })),
      );
    }
    if (word.pronunciation) {
      await tx.insert(pronunciations).values({
        wordId,
        dialectId: word.dialectId ?? null,
        notation: word.pronunciation.notation,
        value: word.pronunciation.value,
        status: childStatusOf(word.status),
        isVerified: word.isVerified,
        createdBy: actorId,
      });
    }
    if (word.images && word.images.length > 0) {
      await tx.insert(wordImages).values(
        word.images.map((img) => ({
          wordId,
          provider: img.provider,
          providerFileId: img.providerFileId,
          sha: img.sha ?? null,
          url: img.url,
          altText: img.altText ?? null,
          isPrimary: img.isPrimary ?? false,
          contentWarnings: img.contentWarnings ?? [],
          attribution: img.attribution ?? null,
          status: childStatusOf(word.status),
          // Stock/github auto-verified; ImageKit staging menunggu tinjauan
          isVerified: wordImageIsAutoVerified(img.provider) || word.isVerified,
          createdBy: actorId,
        })),
      );
    }
  }

  async listWordClasses() {
    const rows = await this.db
      .select()
      .from(wordClasses)
      .where(isNull(wordClasses.deletedAt))
      .orderBy(wordClasses.code);
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      alias: r.alias,
      description: r.description,
      parentId: r.parentId,
    }));
  }
}
