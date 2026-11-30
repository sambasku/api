import { and, asc, desc, eq, exists, inArray, isNull, lt, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import {
  contributionReviews,
  contributions,
  examples,
  meanings,
  meaningTranslations,
  pronunciations,
  searchMisses,
  userSkips,
  users,
  wordAudios,
  wordImages,
  words,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase, AppTransaction } from '@/shared/database/drizzle/client';
import { ConflictError, NotFoundError, ValidationError } from '@/shared/errors/app-error';
import { seededShuffle } from '@/shared/utils/seeded-shuffle';
import { publishOrMergeMeaningsInTx } from '@/modules/word/infrastructure/publish-or-merge-meanings';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  Contribution,
  ContributionEntityType,
  ContributionReview,
  ContributionStatus,
  MySubmission,
  ReviewOutcome,
} from '../domain/entities/contribution.entity';
import {
  decodeContributionQueueCursor,
  encodeContributionQueueCursor,
  type ApplyChildCorrectionCommand,
  type ChildEntityWithParent,
  type ContributionListFilter,
  type ContributionPriorityTier,
  type ContributionRepository,
  type MeaningPatch,
  type ClosedLiveContribution,
  type MyContributionListFilter,
  type ReviewCommand,
} from '../domain/repositories/contribution.repository';

// Tipe transaction Drizzle (pg) - sama dengan word.repository.impl.ts
type Tx = AppTransaction;

function decisionToStatus(decision: ReviewCommand['decision']): ContributionStatus {
  if (decision === 'approve') return 'approved';
  if (decision === 'reject') return 'rejected';
  return 'corrected';
}

function toContribution(row: {
  id: string;
  userId: string;
  username: string | null;
  displayName: string | null;
  guestDisplayName?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  status: string;
  description: string | null;
  createdAt: Date;
  searchMissId: string | null;
  searchMissTerm: string | null;
  searchMissDirection: string | null;
  reopenedBy?: string | null;
  wordLemma?: string | null;
  latestReviewStatus?: ContributionStatus | null;
  latestReviewComment?: string | null;
  latestReviewedAt?: Date | null;
}): Contribution {
  const username = row.username;
  const guest = row.guestDisplayName?.trim() || null;
  const trimmed = row.displayName?.trim() || null;
  return {
    id: row.id,
    userId: row.userId,
    contributorUsername: username,
    // Prefer nama tamu teks-bebas; fallback display_name akun / username
    contributorDisplayName: guest || trimmed || username,
    entityType: row.entityType as Contribution['entityType'],
    entityId: row.entityId,
    action: row.action,
    status: row.status as ContributionStatus,
    description: row.description,
    createdAt: row.createdAt,
    searchMissId: row.searchMissId,
    searchMissTerm: row.searchMissTerm,
    searchMissDirection:
      row.searchMissDirection === 'lemma' || row.searchMissDirection === 'translation'
        ? row.searchMissDirection
        : null,
    wordLemma: row.wordLemma ?? null,
    reopenedBy: row.reopenedBy ?? null,
    ...(row.latestReviewStatus !== undefined
      ? {
          latestReviewStatus: row.latestReviewStatus,
          latestReviewComment: row.latestReviewComment ?? null,
          latestReviewedAt: row.latestReviewedAt ?? null,
        }
      : {}),
  };
}

const contributionColumns = {
  id: contributions.id,
  userId: contributions.userId,
  username: users.username,
  displayName: users.displayName,
  guestDisplayName: contributions.guestDisplayName,
  entityType: contributions.entityType,
  entityId: contributions.entityId,
  action: contributions.action,
  status: contributions.status,
  description: contributions.description,
  createdAt: contributions.createdAt,
  searchMissId: contributions.searchMissId,
  searchMissTerm: searchMisses.term,
  searchMissDirection: searchMisses.direction,
  reopenedBy: contributions.reopenedBy,
};

export class ContributionRepositoryImpl implements ContributionRepository {
  constructor(private readonly db: AppDatabase) {}

  async list(filter: ContributionListFilter): Promise<CursorPage<Contribution>> {
    const mineScope =
      filter.mine && filter.viewerId
        ? or(
            eq(contributions.reopenedBy, filter.viewerId),
            exists(
              this.db
                .select({ one: sql`1` })
                .from(contributionReviews)
                .where(
                  and(
                    eq(contributionReviews.contributionId, contributions.id),
                    eq(contributionReviews.reviewerId, filter.viewerId),
                    isNull(contributionReviews.deletedAt),
                    inArray(contributionReviews.status, ['approved', 'rejected', 'corrected']),
                  ),
                ),
            ),
          )
        : undefined;

    // Antrean global: sembunyikan soft-claim reopen milik orang lain
    // (kecuali admin/root). Mode mine tidak memakai filter ini.
    const reopenVisibility =
      !filter.mine && filter.viewerId && !filter.viewerIsElevated
        ? or(isNull(contributions.reopenedBy), eq(contributions.reopenedBy, filter.viewerId))
        : undefined;

const hideSkipped =
  filter.hideSkipped && filter.viewerId
    ? notExists(
        this.db
          .select({ id: userSkips.id })
          .from(userSkips)
          .where(
            and(
              eq(userSkips.userId, filter.viewerId),
              eq(userSkips.targetType, 'contribution'),
              eq(userSkips.targetId, contributions.id),
            ),
          ),
      )
    : undefined;
// #259: mode daftar dilewati - kebalikan hideSkipped.
const skippedOnly =
  filter.skippedOnly && filter.viewerId
    ? exists(
        this.db
          .select({ id: userSkips.id })
          .from(userSkips)
          .where(
            and(
              eq(userSkips.userId, filter.viewerId),
              eq(userSkips.targetType, 'contribution'),
              eq(userSkips.targetId, contributions.id),
            ),
          ),
      )
    : undefined;

    const priorityQueue = filter.status === 'pending' && !filter.mine;

    // #371: Antrean Sesi Tinjau (pending, bukan mine):
    // Tier 0 = belum ada voting sama sekali (urut paling tua dulu)
    // Tier 1 = ada voting minus (value = -1) pada kontribusi belum diverifikasi
    // Tier 2 = sisanya (sudah ada voting positif saja, urut paling tua dulu)
    //
    // JANGAN pakai EXISTS berkorelasi di ORDER BY: SQLite evaluasi per baris
    // pending (+ nested meanings) → listing Mulai tinjau stuck skeleton di prod
    // (mobile#423). Satu LEFT JOIN agregat vote = satu pass.
    // Subquery inline (bukan sql`.as()`): drizzle/libsql lokal tidak
    // emit alias JOIN dari `.as('vote_flags')` → SQLITE_ERROR no such table.
    const voteFlagsJoin = sql`(
      SELECT
        c2.id AS contribution_id,
        MAX(CASE WHEN v2.id IS NOT NULL THEN 1 ELSE 0 END) AS has_any,
        MAX(CASE WHEN v2.value = -1 THEN 1 ELSE 0 END) AS has_down
      FROM contributions AS c2
      LEFT JOIN meanings AS m2
        ON c2.entity_type = 'word'
       AND m2.word_id = c2.entity_id
       AND m2.deleted_at IS NULL
      LEFT JOIN votes AS v2 ON (
        (
          c2.entity_type = 'word'
          AND (
            (v2.entity_type = 'word' AND v2.entity_id = c2.entity_id)
            OR (v2.entity_type = 'meaning' AND v2.entity_id = m2.id)
          )
        )
        OR (
          c2.entity_type <> 'word'
          AND v2.entity_type = c2.entity_type
          AND v2.entity_id = c2.entity_id
        )
      )
      WHERE c2.deleted_at IS NULL AND c2.status = 'pending'
      GROUP BY c2.id
    ) AS vote_flags`;
    const priorityTierExpr = sql<number>`CASE
      WHEN COALESCE(vote_flags.has_any, 0) = 0 THEN 0
      WHEN vote_flags.has_down = 1 THEN 1
      ELSE 2
    END`.mapWith(Number);

    let cursorClause: SQL | undefined;
    if (filter.cursor) {
      if (priorityQueue) {
        let decoded;
        try {
          decoded = decodeContributionQueueCursor(filter.cursor);
        } catch {
          throw new ValidationError([{ field: 'cursor', message: 'Format cursor tidak valid' }]);
        }
        cursorClause = sql`(${priorityTierExpr}, ${contributions.id}) > (${decoded.tier}, ${decoded.id})`;
      } else {
        if (filter.cursor.length !== 26) {
          throw new ValidationError([{ field: 'cursor', message: 'Format cursor tidak valid' }]);
        }
        cursorClause = lt(contributions.id, filter.cursor);
      }
    }

    const listWhere = and(
      isNull(contributions.deletedAt),
      filter.status ? eq(contributions.status, filter.status) : undefined,
      filter.entityType ? eq(contributions.entityType, filter.entityType) : undefined,
      filter.action ? eq(contributions.action, filter.action) : undefined,
      filter.wordId ? this.belongsToWord(filter.wordId) : undefined,
      cursorClause,
      mineScope,
      reopenVisibility,
      hideSkipped,
      skippedOnly,
    );

    const rows = priorityQueue
      ? await this.db
          .select({
            ...contributionColumns,
            priorityTier: priorityTierExpr,
          })
          .from(contributions)
          .leftJoin(users, eq(users.id, contributions.userId))
          .leftJoin(searchMisses, eq(searchMisses.id, contributions.searchMissId))
          .leftJoin(voteFlagsJoin, sql`vote_flags.contribution_id = ${contributions.id}`)
          .where(listWhere)
          .orderBy(asc(priorityTierExpr), asc(contributions.id))
          .limit(filter.limit + 1)
      : await this.db
          .select(contributionColumns)
          .from(contributions)
          .leftJoin(users, eq(users.id, contributions.userId))
          .leftJoin(searchMisses, eq(searchMisses.id, contributions.searchMissId))
          .where(listWhere)
          .orderBy(desc(contributions.id))
          .limit(filter.limit + 1);

    const hasMore = rows.length > filter.limit;
    const sliced = hasMore ? rows.slice(0, filter.limit) : rows;
    const lemmaByKey = await this.resolveWordLemmas(sliced);
    const latestReviews = filter.mine
      ? await this.resolveLatestReviews(sliced.map((r) => r.id))
      : null;
    const mapped = sliced.map((row) => {
      const latest = latestReviews?.get(row.id);
      return toContribution({
        ...row,
        wordLemma: lemmaByKey.get(`${row.entityType}:${row.entityId}`) ?? null,
        ...(latest
          ? {
              latestReviewStatus: latest.status,
              latestReviewComment: latest.comment,
              latestReviewedAt: latest.createdAt,
            }
          : {}),
      });
    });
    // Antrean tinjau (bukan mine): buang orphan anak tanpa lemma parent -
    // kartu akan kosong / judul "meaning". Riwayat (mine) tetap lengkap.
    const items =
      filter.mine
        ? mapped
        : mapped.filter(
            (item) =>
              item.entityType === 'word' ||
              (item.wordLemma != null && item.wordLemma.trim() !== ''),
          );
    // Acak isi halaman per user (seeded, stabil untuk request identik) supaya
    // antrean verifikator tidak seragam. Cursor tetap dari keyset asli -
    // diambil SEBELUM acak agar pagination tidak melompat/duplikat.
    const lastRow = sliced[sliced.length - 1];
    const nextCursor = !hasMore || !lastRow
      ? null
      : priorityQueue
        ? encodeContributionQueueCursor({
            tier: ((lastRow as { priorityTier?: number }).priorityTier ?? 2) as ContributionPriorityTier,
            id: lastRow.id,
          })
        : lastRow.id;
    return {
      items:
        filter.randomize === true && !filter.mine && filter.viewerId
          ? seededShuffle(items, `${filter.viewerId}:${filter.status ?? ''}:${filter.cursor ?? ''}`)
          : items,
      nextCursor,
      hasMore,
    };
  }

  async listMine(filter: MyContributionListFilter): Promise<CursorPage<MySubmission>> {
    const rows = await this.db
      .select(contributionColumns)
      .from(contributions)
      .leftJoin(users, eq(users.id, contributions.userId))
      .leftJoin(searchMisses, eq(searchMisses.id, contributions.searchMissId))
      .where(
        and(
          isNull(contributions.deletedAt),
          eq(contributions.userId, filter.userId),
          filter.status ? eq(contributions.status, filter.status) : undefined,
          filter.cursor ? lt(contributions.id, filter.cursor) : undefined,
        ),
      )
      .orderBy(desc(contributions.id))
      .limit(filter.limit + 1);

    const hasMore = rows.length > filter.limit;
    const sliced = hasMore ? rows.slice(0, filter.limit) : rows;
    const parents = await this.resolveWordParents(sliced);
    const comments = await this.resolveReviewComments(sliced.map((r) => r.id));
    const items: MySubmission[] = sliced.map((row) => {
      const key = `${row.entityType}:${row.entityId}`;
      const parent = parents.get(key);
      const wordId =
        row.entityType === 'word' ? row.entityId : (parent?.wordId ?? null);
      return {
        id: row.id,
        kind: 'contribution',
        entityType: row.entityType as ContributionEntityType,
        lemma: parent?.lemma ?? null,
        status: row.status as ContributionStatus,
        createdAt: row.createdAt,
        reviewComment: comments.get(row.id) ?? null,
        wordId,
        action: row.action,
        reason: null,
        reasonCode: null,
        reviewedAt: null,
      };
    });
    return {
      items,
      nextCursor: hasMore && items.length > 0 ? items[items.length - 1]!.id : null,
      hasMore,
    };
  }

  async findById(id: string): Promise<Contribution | null> {
    const [row] = await this.db
      .select(contributionColumns)
      .from(contributions)
      .leftJoin(users, eq(users.id, contributions.userId))
      .leftJoin(searchMisses, eq(searchMisses.id, contributions.searchMissId))
      .where(and(eq(contributions.id, id), isNull(contributions.deletedAt)))
      .limit(1);
    if (!row) return null;
    const lemmaByKey = await this.resolveWordLemmas([row]);
    return toContribution({
      ...row,
      wordLemma: lemmaByKey.get(`${row.entityType}:${row.entityId}`) ?? null,
    });
  }

  /**
   * Batch-resolve lemma + word_id parent untuk antrean / Kontribusi Saya.
   * word = lemma + id sendiri; entity anak = parent.
   */
  private async resolveWordParents(
    items: Array<{ entityType: string; entityId: string }>,
  ): Promise<Map<string, { lemma: string; wordId: string }>> {
    const out = new Map<string, { lemma: string; wordId: string }>();
    if (items.length === 0) return out;

    const idsOf = (type: string) =>
      items.filter((i) => i.entityType === type).map((i) => i.entityId);

    const wordIds = idsOf('word');
    if (wordIds.length > 0) {
      const rows = await this.db
        .select({ id: words.id, lemma: words.lemma })
        .from(words)
        .where(inArray(words.id, wordIds));
      for (const r of rows) out.set(`word:${r.id}`, { lemma: r.lemma, wordId: r.id });
    }

    const pronunciationIds = idsOf('pronunciation');
    if (pronunciationIds.length > 0) {
      const rows = await this.db
        .select({ id: pronunciations.id, lemma: words.lemma, wordId: pronunciations.wordId })
        .from(pronunciations)
        .innerJoin(words, eq(words.id, pronunciations.wordId))
        .where(inArray(pronunciations.id, pronunciationIds));
      for (const r of rows) out.set(`pronunciation:${r.id}`, { lemma: r.lemma, wordId: r.wordId });
    }

    const imageIds = idsOf('word_image');
    if (imageIds.length > 0) {
      const rows = await this.db
        .select({ id: wordImages.id, lemma: words.lemma, wordId: wordImages.wordId })
        .from(wordImages)
        .innerJoin(words, eq(words.id, wordImages.wordId))
        .where(inArray(wordImages.id, imageIds));
      for (const r of rows) out.set(`word_image:${r.id}`, { lemma: r.lemma, wordId: r.wordId });
    }

    const audioIds = idsOf('word_audio');
    if (audioIds.length > 0) {
      const rows = await this.db
        .select({ id: wordAudios.id, lemma: words.lemma, wordId: wordAudios.wordId })
        .from(wordAudios)
        .innerJoin(words, eq(words.id, wordAudios.wordId))
        .where(inArray(wordAudios.id, audioIds));
      for (const r of rows) out.set(`word_audio:${r.id}`, { lemma: r.lemma, wordId: r.wordId });
    }

    const meaningIds = idsOf('meaning');
    if (meaningIds.length > 0) {
      const rows = await this.db
        .select({ id: meanings.id, lemma: words.lemma, wordId: meanings.wordId })
        .from(meanings)
        .innerJoin(words, eq(words.id, meanings.wordId))
        .where(inArray(meanings.id, meaningIds));
      for (const r of rows) out.set(`meaning:${r.id}`, { lemma: r.lemma, wordId: r.wordId });
    }

    const exampleIds = idsOf('example');
    if (exampleIds.length > 0) {
      const rows = await this.db
        .select({ id: examples.id, lemma: words.lemma, wordId: meanings.wordId })
        .from(examples)
        .innerJoin(meanings, eq(meanings.id, examples.meaningId))
        .innerJoin(words, eq(words.id, meanings.wordId))
        .where(inArray(examples.id, exampleIds));
      for (const r of rows) out.set(`example:${r.id}`, { lemma: r.lemma, wordId: r.wordId });
    }

    return out;
  }

  private async resolveWordLemmas(
    items: Array<{ entityType: string; entityId: string }>,
  ): Promise<Map<string, string>> {
    const parents = await this.resolveWordParents(items);
    const out = new Map<string, string>();
    for (const [key, value] of parents) out.set(key, value.lemma);
    return out;
  }

  private async resolveReviewComments(ids: string[]): Promise<Map<string, string | null>> {
    const out = new Map<string, string | null>();
    if (ids.length === 0) return out;
    const rows = await this.db
      .select({
        contributionId: contributionReviews.contributionId,
        comment: contributionReviews.comment,
        createdAt: contributionReviews.createdAt,
      })
      .from(contributionReviews)
      .where(
        and(inArray(contributionReviews.contributionId, ids), isNull(contributionReviews.deletedAt)),
      )
      .orderBy(desc(contributionReviews.createdAt));
    for (const row of rows) {
      if (out.has(row.contributionId)) continue;
      out.set(row.contributionId, row.comment);
    }
    return out;
  }

  private async resolveLatestReviews(
    ids: string[],
  ): Promise<Map<string, { status: ContributionStatus; comment: string | null; createdAt: Date }>> {
    const out = new Map<string, { status: ContributionStatus; comment: string | null; createdAt: Date }>();
    if (ids.length === 0) return out;
    const rows = await this.db
      .select({
        contributionId: contributionReviews.contributionId,
        status: contributionReviews.status,
        comment: contributionReviews.comment,
        createdAt: contributionReviews.createdAt,
      })
      .from(contributionReviews)
      .where(
        and(inArray(contributionReviews.contributionId, ids), isNull(contributionReviews.deletedAt)),
      )
      .orderBy(desc(contributionReviews.createdAt));
    for (const row of rows) {
      if (out.has(row.contributionId)) continue;
      out.set(row.contributionId, {
        status: row.status as ContributionStatus,
        comment: row.comment,
        createdAt: row.createdAt,
      });
    }
    return out;
  }

  async findReview(contributionId: string): Promise<ContributionReview | null> {
    const [row] = await this.db
      .select({
        reviewerId: contributionReviews.reviewerId,
        status: contributionReviews.status,
        comment: contributionReviews.comment,
        createdAt: contributionReviews.createdAt,
      })
      .from(contributionReviews)
      .where(and(eq(contributionReviews.contributionId, contributionId), isNull(contributionReviews.deletedAt)))
      .orderBy(desc(contributionReviews.createdAt))
      .limit(1);
    return row ? { ...row, status: row.status as ContributionStatus } : null;
  }

  async listReviews(contributionId: string): Promise<ContributionReview[]> {
    const rows = await this.db
      .select({
        reviewerId: contributionReviews.reviewerId,
        status: contributionReviews.status,
        comment: contributionReviews.comment,
        createdAt: contributionReviews.createdAt,
      })
      .from(contributionReviews)
      .where(and(eq(contributionReviews.contributionId, contributionId), isNull(contributionReviews.deletedAt)))
      .orderBy(desc(contributionReviews.createdAt));
    return rows.map((row) => ({ ...row, status: row.status as ContributionStatus }));
  }

  async reopen(cmd: {
    contributionId: string;
    actorId: string;
  }): Promise<{
    contributionId: string;
    entityType: ContributionEntityType;
    entityId: string;
    status: 'pending';
    reopenedBy: string;
  }> {
    return this.db.transaction(async (tx) => {
      const [contrib] = await tx
        .select()
        .from(contributions)
        .where(and(eq(contributions.id, cmd.contributionId), isNull(contributions.deletedAt)))
        .limit(1);
      if (!contrib) {
        throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Kontribusi dengan id tersebut tidak ditemukan');
      }
      if (contrib.status === 'pending') {
        throw new ConflictError(
          'CONTRIBUTION_NOT_REOPENABLE',
          'Kontribusi ini masih menunggu review - tidak perlu dibuka ulang',
        );
      }
      if (!['approved', 'rejected', 'corrected'].includes(contrib.status)) {
        throw new ConflictError(
          'CONTRIBUTION_NOT_REOPENABLE',
          'Status kontribusi tidak bisa dibuka ulang',
        );
      }

      const entityType = contrib.entityType as ContributionEntityType;
      const entityId = contrib.entityId;
      const now = new Date();

      await this.rollbackEntityForReopen(tx, entityType, entityId, cmd.actorId, now);

      const updated = await tx
        .update(contributions)
        .set({ status: 'pending', reopenedBy: cmd.actorId })
        .where(
          and(
            eq(contributions.id, contrib.id),
            inArray(contributions.status, ['approved', 'rejected', 'corrected']),
            isNull(contributions.deletedAt),
          ),
        )
        .returning({ id: contributions.id });
      if (updated.length === 0) {
        throw new ConflictError(
          'CONTRIBUTION_NOT_REOPENABLE',
          'Kontribusi tidak bisa dibuka ulang - status sudah berubah',
        );
      }

      return {
        contributionId: contrib.id,
        entityType,
        entityId,
        status: 'pending' as const,
        reopenedBy: cmd.actorId,
      };
    });
  }

  private async rollbackEntityForReopen(
    tx: Tx,
    entityType: ContributionEntityType,
    entityId: string,
    actorId: string,
    now: Date,
  ): Promise<void> {
    switch (entityType) {
      case 'word': {
        const [word] = await tx
          .select({ id: words.id, deletedAt: words.deletedAt })
          .from(words)
          .where(eq(words.id, entityId))
          .limit(1);
        if (!word || word.deletedAt) {
          throw new ConflictError(
            'CONTRIBUTION_NOT_REOPENABLE',
            'Kata sudah digabung atau dihapus - tidak bisa dibuka ulang',
          );
        }
        await tx
          .update(words)
          .set({
            status: 'pending_review',
            isVerified: false,
            verifiedBy: null,
            verifiedAt: null,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(and(eq(words.id, entityId), isNull(words.deletedAt)));
        await this.setWordChildrenPendingReview(tx, entityId, actorId, now);
        break;
      }
      case 'pronunciation': {
        const updated = await tx
          .update(pronunciations)
          .set({
            status: 'pending_review',
            isVerified: false,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(and(eq(pronunciations.id, entityId), isNull(pronunciations.deletedAt)))
          .returning({ id: pronunciations.id });
        if (updated.length === 0) {
          throw new ConflictError(
            'CONTRIBUTION_NOT_REOPENABLE',
            'Pengucapan tidak ditemukan atau sudah dihapus - tidak bisa dibuka ulang',
          );
        }
        break;
      }
      case 'word_image': {
        // Reject soft-delete baris; restore agar bisa ditinjau lagi.
        const updated = await tx
          .update(wordImages)
          .set({
            status: 'pending_review',
            isVerified: false,
            deletedAt: null,
          })
          .where(eq(wordImages.id, entityId))
          .returning({ id: wordImages.id });
        if (updated.length === 0) {
          throw new ConflictError(
            'CONTRIBUTION_NOT_REOPENABLE',
            'Gambar tidak ditemukan - tidak bisa dibuka ulang',
          );
        }
        break;
      }
      case 'word_audio': {
        const updated = await tx
          .update(wordAudios)
          .set({ status: 'pending_review', isVerified: false })
          .where(and(eq(wordAudios.id, entityId), isNull(wordAudios.deletedAt)))
          .returning({ id: wordAudios.id });
        if (updated.length === 0) {
          throw new ConflictError(
            'CONTRIBUTION_NOT_REOPENABLE',
            'Audio tidak ditemukan atau sudah dihapus - tidak bisa dibuka ulang',
          );
        }
        break;
      }
      case 'example': {
        const updated = await tx
          .update(examples)
          .set({
            status: 'pending_review',
            isVerified: false,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(and(eq(examples.id, entityId), isNull(examples.deletedAt)))
          .returning({ id: examples.id });
        if (updated.length === 0) {
          throw new ConflictError(
            'CONTRIBUTION_NOT_REOPENABLE',
            'Contoh kalimat tidak ditemukan atau sudah dihapus - tidak bisa dibuka ulang',
          );
        }
        break;
      }
      case 'meaning': {
        const updated = await tx
          .update(meanings)
          .set({
            status: 'pending_review',
            isVerified: false,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(and(eq(meanings.id, entityId), isNull(meanings.deletedAt)))
          .returning({ id: meanings.id });
        if (updated.length === 0) {
          throw new ConflictError(
            'CONTRIBUTION_NOT_REOPENABLE',
            'Makna tidak ditemukan atau sudah dihapus - tidak bisa dibuka ulang',
          );
        }
        break;
      }
      default:
        throw new ConflictError(
          'CONTRIBUTION_NOT_REOPENABLE',
          'Jenis entitas ini tidak bisa dibuka ulang',
        );
    }
  }

  private async setWordChildrenPendingReview(
    tx: Tx,
    wordId: string,
    actorId: string,
    now: Date,
  ): Promise<void> {
    const meaningRows = await tx.select({ id: meanings.id }).from(meanings).where(eq(meanings.wordId, wordId));
    await tx
      .update(meanings)
      .set({ status: 'pending_review', isVerified: false, updatedBy: actorId, updatedAt: now })
      .where(eq(meanings.wordId, wordId));
    if (meaningRows.length > 0) {
      await tx
        .update(examples)
        .set({ status: 'pending_review', isVerified: false, updatedBy: actorId, updatedAt: now })
        .where(inArray(examples.meaningId, meaningRows.map((m) => m.id)));
    }
    await tx
      .update(pronunciations)
      .set({ status: 'pending_review', isVerified: false, updatedBy: actorId, updatedAt: now })
      .where(eq(pronunciations.wordId, wordId));
    // Foto yang di-soft-delete saat approve (image_decisions reject) tidak
    // di-restore - batasan v1. Hanya anak yang masih hidup.
    await tx
      .update(wordImages)
      .set({ status: 'pending_review', isVerified: false })
      .where(and(eq(wordImages.wordId, wordId), isNull(wordImages.deletedAt)));
    await tx
      .update(wordAudios)
      .set({ status: 'pending_review', isVerified: false })
      .where(and(eq(wordAudios.wordId, wordId), isNull(wordAudios.deletedAt)));
  }

  async findChildWithParent(
    entityType: 'pronunciation' | 'word_image' | 'word_audio' | 'example' | 'meaning',
    entityId: string,
  ): Promise<ChildEntityWithParent | null> {
    if (entityType === 'pronunciation') {
      const [row] = await this.db
        .select({
          id: pronunciations.id,
          wordId: pronunciations.wordId,
          wordLemma: words.lemma,
          notation: pronunciations.notation,
          value: pronunciations.value,
          dialectId: pronunciations.dialectId,
          audioUrl: pronunciations.audioUrl,
          speakerName: pronunciations.speakerName,
          notes: pronunciations.notes,
          status: pronunciations.status,
          isVerified: pronunciations.isVerified,
          isCorrected: pronunciations.isCorrected,
        })
        .from(pronunciations)
        .innerJoin(words, eq(words.id, pronunciations.wordId))
        .where(and(eq(pronunciations.id, entityId), isNull(pronunciations.deletedAt)))
        .limit(1);
      if (!row) return null;
      const { id, wordId, wordLemma, notation, value, dialectId, audioUrl, speakerName, notes, status, isVerified, isCorrected } = row;
      return {
        id,
        wordId,
        wordLemma,
        data: { notation, value, dialect_id: dialectId, audio_url: audioUrl, speaker_name: speakerName, notes },
        status,
        isVerified,
        isCorrected,
      };
    }

    if (entityType === 'word_image') {
      const [row] = await this.db
        .select({
          id: wordImages.id,
          wordId: wordImages.wordId,
          wordLemma: words.lemma,
          provider: wordImages.provider,
          providerFileId: wordImages.providerFileId,
          url: wordImages.url,
          altText: wordImages.altText,
          isPrimary: wordImages.isPrimary,
          status: wordImages.status,
          isVerified: wordImages.isVerified,
          isCorrected: wordImages.isCorrected,
        })
        .from(wordImages)
        .innerJoin(words, eq(words.id, wordImages.wordId))
        .where(and(eq(wordImages.id, entityId), isNull(wordImages.deletedAt)))
        .limit(1);
      if (!row) return null;
      const { id, wordId, wordLemma, provider, providerFileId, url, altText, isPrimary, status, isVerified, isCorrected } = row;
      return {
        id,
        wordId,
        wordLemma,
        data: { provider, provider_file_id: providerFileId, url, alt_text: altText, is_primary: isPrimary },
        status,
        isVerified,
        isCorrected,
      };
    }

    if (entityType === 'word_audio') {
      const [row] = await this.db
        .select({
          id: wordAudios.id,
          wordId: wordAudios.wordId,
          wordLemma: words.lemma,
          exampleId: wordAudios.exampleId,
          dialectId: wordAudios.dialectId,
          url: wordAudios.url,
          mimeType: wordAudios.mimeType,
          fileSize: wordAudios.fileSize,
          durationMs: wordAudios.durationMs,
          speakerName: wordAudios.speakerName,
          isPrimary: wordAudios.isPrimary,
          status: wordAudios.status,
          isVerified: wordAudios.isVerified,
          isCorrected: wordAudios.isCorrected,
        })
        .from(wordAudios)
        .innerJoin(words, eq(words.id, wordAudios.wordId))
        .where(and(eq(wordAudios.id, entityId), isNull(wordAudios.deletedAt)))
        .limit(1);
      if (!row) return null;
      const {
        id,
        wordId,
        wordLemma,
        exampleId,
        dialectId,
        url,
        mimeType,
        fileSize,
        durationMs,
        speakerName,
        isPrimary,
        status,
        isVerified,
        isCorrected,
      } = row;
      return {
        id,
        wordId,
        wordLemma,
        data: {
          word_id: wordId,
          example_id: exampleId,
          url,
          speaker_name: speakerName,
          dialect_id: dialectId,
          is_primary: isPrimary,
          duration_ms: durationMs,
          mime_type: mimeType,
          file_size: fileSize,
        },
        status,
        isVerified,
        isCorrected,
      };
    }

    // 17-api-usul-definisi.md: definisi kontribusi pada kata existing -
    // makna + terjemahannya (batch kedua, pola word detail).
    if (entityType === 'meaning') {
      // Include soft-deleted: antrean review masih menunjuk entity yang baru
      // dihapus/diganti, jangan kirim entity null (UI kosong + judul "meaning").
      const [row] = await this.db
        .select({
          id: meanings.id,
          wordId: meanings.wordId,
          wordLemma: words.lemma,
          wordClassId: meanings.wordClassId,
          definition: meanings.definition,
          isHaveDefinition: meanings.isHaveDefinition,
          isHaveTranslation: meanings.isHaveTranslation,
          meaningSource: meanings.meaningSource,
          status: meanings.status,
          isVerified: meanings.isVerified,
          isCorrected: meanings.isCorrected,
        })
        .from(meanings)
        .leftJoin(words, eq(words.id, meanings.wordId))
        .where(eq(meanings.id, entityId))
        .limit(1);
      if (!row) return null;

      const translationRows = row.wordId
        ? await this.db
            .select({
              languageId: meaningTranslations.languageId,
              translationText: meaningTranslations.translationText,
              translationType: meaningTranslations.translationType,
            })
            .from(meaningTranslations)
            .where(
              and(
                eq(meaningTranslations.meaningId, row.id),
                isNull(meaningTranslations.deletedAt),
              ),
            )
        : [];

      return {
        id: row.id,
        wordId: row.wordId,
        wordLemma: row.wordLemma,
        data: {
          word_class_id: row.wordClassId,
          definition: row.definition,
          is_have_definition: row.isHaveDefinition,
          is_have_translation: row.isHaveTranslation,
          meaning_source: row.meaningSource,
          translations: translationRows.map((t) => ({
            language_id: t.languageId,
            translation_text: t.translationText,
            translation_type: t.translationType,
          })),
        },
        status: row.status,
        isVerified: row.isVerified,
        isCorrected: row.isCorrected,
      };
    }

    const [row] = await this.db
      .select({
        id: examples.id,
        meaningId: examples.meaningId,
        wordId: meanings.wordId,
        wordLemma: words.lemma,
        sourceLanguageId: examples.sourceLanguageId,
        sourceSentence: examples.sourceSentence,
        targetLanguageId: examples.targetLanguageId,
        targetSentence: examples.targetSentence,
        sourceType: examples.sourceType,
        notes: examples.notes,
        status: examples.status,
        isVerified: examples.isVerified,
        isCorrected: examples.isCorrected,
      })
      .from(examples)
      .innerJoin(meanings, eq(meanings.id, examples.meaningId))
      .innerJoin(words, eq(words.id, meanings.wordId))
      .where(and(eq(examples.id, entityId), isNull(examples.deletedAt)))
      .limit(1);
    if (!row) return null;
    const {
      id,
      meaningId,
      wordId,
      wordLemma,
      sourceLanguageId,
      sourceSentence,
      targetLanguageId,
      targetSentence,
      sourceType,
      notes,
      status,
      isVerified,
      isCorrected,
    } = row;
    return {
      id,
      wordId,
      wordLemma,
      meaningId,
      data: {
        source_language_id: sourceLanguageId,
        source_sentence: sourceSentence,
        target_language_id: targetLanguageId,
        target_sentence: targetSentence,
        source_type: sourceType,
        notes,
      },
      status,
      isVerified,
      isCorrected,
    };
  }

  /**
   * Kontribusi milik satu kata: baris word itu sendiri, atau anak
   * (pelafalan, gambar, audio, makna, contoh) yang parent-nya kata itu.
   */
  private belongsToWord(wordId: string) {
    return or(
      and(eq(contributions.entityType, 'word'), eq(contributions.entityId, wordId)),
      and(
        eq(contributions.entityType, 'pronunciation'),
        inArray(
          contributions.entityId,
          this.db.select({ id: pronunciations.id }).from(pronunciations).where(eq(pronunciations.wordId, wordId)),
        ),
      ),
      and(
        eq(contributions.entityType, 'word_image'),
        inArray(
          contributions.entityId,
          this.db.select({ id: wordImages.id }).from(wordImages).where(eq(wordImages.wordId, wordId)),
        ),
      ),
      and(
        eq(contributions.entityType, 'word_audio'),
        inArray(
          contributions.entityId,
          this.db.select({ id: wordAudios.id }).from(wordAudios).where(eq(wordAudios.wordId, wordId)),
        ),
      ),
      and(
        eq(contributions.entityType, 'meaning'),
        inArray(
          contributions.entityId,
          this.db.select({ id: meanings.id }).from(meanings).where(eq(meanings.wordId, wordId)),
        ),
      ),
      and(
        eq(contributions.entityType, 'example'),
        inArray(
          contributions.entityId,
          this.db
            .select({ id: examples.id })
            .from(examples)
            .innerJoin(meanings, eq(examples.meaningId, meanings.id))
            .where(eq(meanings.wordId, wordId)),
        ),
      ),
    );
  }

  async withPendingLock<T>(id: string, work: (tx: unknown) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await this.claimPending(tx, id);
      return work(tx);
    });
  }

  /**
   * LibSQL/SQLite tidak punya SELECT FOR UPDATE. Klaim = UPDATE yang hanya
   * cocok selagi status masih pending; menulis baris itu memegang write
   * lock sampai transaksi commit. Panggilan kedua menunggu, lalu 409.
   */
  private async claimPending(tx: Tx, id: string): Promise<void> {
    const [contrib] = await tx
      .select({ id: contributions.id, description: contributions.description, status: contributions.status })
      .from(contributions)
      .where(and(eq(contributions.id, id), isNull(contributions.deletedAt)))
      .limit(1);
    if (!contrib) {
      throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Kontribusi dengan id tersebut tidak ditemukan');
    }
    if (contrib.status !== 'pending') {
      throw new ConflictError(
        'CONTRIBUTION_ALREADY_REVIEWED',
        'Kontribusi ini sudah diproses - sudah ada keputusan review',
      );
    }
    const claimed = await tx
      .update(contributions)
      .set({ description: contrib.description })
      .where(and(eq(contributions.id, id), eq(contributions.status, 'pending'), isNull(contributions.deletedAt)))
      .returning({ id: contributions.id });
    if (claimed.length === 0) {
      throw new ConflictError(
        'CONTRIBUTION_ALREADY_REVIEWED',
        'Kontribusi ini sudah diproses - sudah ada keputusan review',
      );
    }
  }

  async review(cmd: ReviewCommand, tx?: unknown): Promise<ReviewOutcome> {
    if (tx) return this.reviewOn(tx as Tx, cmd);
    return this.db.transaction((inner) => this.reviewOn(inner, cmd));
  }

  private async reviewOn(tx: Tx, cmd: ReviewCommand): Promise<ReviewOutcome> {
      // Klaim baris dulu kecuali caller sudah memegang lock (withPendingLock).
      if (!cmd.alreadyClaimed) {
        await this.claimPending(tx, cmd.contributionId);
      }
      const [contrib] = await tx
        .select()
        .from(contributions)
        .where(and(eq(contributions.id, cmd.contributionId), isNull(contributions.deletedAt)))
        .limit(1);
      if (!contrib) {
        throw new NotFoundError('CONTRIBUTION_NOT_FOUND', 'Kontribusi dengan id tersebut tidak ditemukan');
      }
      if (contrib.status !== 'pending') {
        throw new ConflictError(
          'CONTRIBUTION_ALREADY_REVIEWED',
          'Kontribusi ini sudah diproses - sudah ada keputusan review',
        );
      }

      const now = new Date();
      const entityType = contrib.entityType as ContributionEntityType;
      let entityId = contrib.entityId;
      let mergedIntoWordId: string | null = null;

      switch (entityType) {
        case 'word': {
          const wordOutcome = await this.reviewWord(tx, contrib.entityId, cmd, now);
          entityId = wordOutcome.entityId;
          mergedIntoWordId = wordOutcome.mergedIntoWordId;
          break;
        }
        case 'pronunciation':
          await this.reviewPronunciation(tx, contrib.entityId, cmd, now);
          break;
        case 'word_image':
          await this.reviewWordImage(tx, contrib.entityId, cmd);
          break;
        case 'word_audio':
          await this.reviewWordAudio(tx, contrib.entityId, cmd);
          break;
        case 'example':
          await this.reviewExample(tx, contrib.entityId, cmd, now);
          break;
        case 'meaning':
          await this.reviewMeaning(tx, contrib.entityId, cmd, now);
          break;
      }

      const status = decisionToStatus(cmd.decision);
      const closed = await tx
        .update(contributions)
        .set({ status, reopenedBy: null })
        .where(and(eq(contributions.id, contrib.id), eq(contributions.status, 'pending')))
        .returning({ id: contributions.id });
      if (closed.length === 0) {
        throw new ConflictError(
          'CONTRIBUTION_ALREADY_REVIEWED',
          'Kontribusi ini sudah diproses - sudah ada keputusan review',
        );
      }
      await tx.insert(contributionReviews).values({
        contributionId: contrib.id,
        reviewerId: cmd.reviewerId,
        status,
        comment: cmd.comment,
      });

      return {
        contributionId: contrib.id,
        entityType,
        entityId,
        status,
        contributorUserId: contrib.userId,
        ...(mergedIntoWordId ? { mergedIntoWordId } : {}),
      };
  }

  // Koreksi tanpa publish: isi berubah, is_corrected true, kontribusi tetap pending.
  // Kata/media yang sudah tayang tetap tayang (belum diverifikasi). Yang masih
  // pending_review (legacy) tetap tersembunyi.
  private async childStatusAfterQuietCorrection(
    tx: Tx,
    cmd: ApplyChildCorrectionCommand,
  ): Promise<'published' | 'pending_review'> {
    const id = cmd.entityId;
    const alive = isNull(
      cmd.entityType === 'pronunciation'
        ? pronunciations.deletedAt
        : cmd.entityType === 'word_image'
          ? wordImages.deletedAt
          : cmd.entityType === 'word_audio'
            ? wordAudios.deletedAt
            : cmd.entityType === 'meaning'
              ? meanings.deletedAt
              : examples.deletedAt,
    );
    const table =
      cmd.entityType === 'pronunciation'
        ? pronunciations
        : cmd.entityType === 'word_image'
          ? wordImages
          : cmd.entityType === 'word_audio'
            ? wordAudios
            : cmd.entityType === 'meaning'
              ? meanings
              : examples;
    const [row] = await tx
      .select({ status: table.status })
      .from(table)
      .where(and(eq(table.id, id), alive))
      .limit(1);
    return row?.status === 'published' ? 'published' : 'pending_review';
  }

  async applyChildCorrection(cmd: ApplyChildCorrectionCommand): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      const [pending] = await tx
        .select({ id: contributions.id })
        .from(contributions)
        .where(
          and(
            eq(contributions.entityType, cmd.entityType),
            eq(contributions.entityId, cmd.entityId),
            eq(contributions.status, 'pending'),
            isNull(contributions.deletedAt),
          ),
        )
        .limit(1);
      if (!pending) {
        throw new ConflictError(
          'CONTRIBUTION_ALREADY_REVIEWED',
          'Kontribusi ini sudah diproses - sudah ada keputusan review',
        );
      }
      await this.claimPending(tx, pending.id);
      const nextStatus = await this.childStatusAfterQuietCorrection(tx, cmd);
      switch (cmd.entityType) {
        case 'pronunciation': {
          const p = cmd.pronunciation;
          if (!p) throw new Error('patch pronunciation hilang pada koreksi tanpa publish');
          await tx
            .update(pronunciations)
            .set({
              notation: p.notation,
              value: p.value,
              dialectId: p.dialectId,
              audioUrl: p.audioUrl,
              speakerName: p.speakerName,
              notes: p.notes,
              status: nextStatus,
              isVerified: false,
              isCorrected: true,
              updatedBy: cmd.actorId,
              updatedAt: now,
            })
            .where(and(eq(pronunciations.id, cmd.entityId), isNull(pronunciations.deletedAt)));
          break;
        }
        case 'word_image': {
          const p = cmd.wordImage;
          if (!p) throw new Error('patch word_image hilang pada koreksi tanpa publish');
          await tx
            .update(wordImages)
            .set({
              url: p.url,
              providerFileId: p.providerFileId,
              altText: p.altText,
              isPrimary: p.isPrimary,
              status: nextStatus,
              isVerified: false,
              isCorrected: true,
            })
            .where(and(eq(wordImages.id, cmd.entityId), isNull(wordImages.deletedAt)));
          break;
        }
        case 'word_audio': {
          const p = cmd.wordAudio;
          if (!p) throw new Error('patch word_audio hilang pada koreksi tanpa publish');
          await tx
            .update(wordAudios)
            .set({
              speakerName: p.speakerName,
              dialectId: p.dialectId,
              isPrimary: p.isPrimary,
              status: nextStatus,
              isVerified: false,
              isCorrected: true,
            })
            .where(and(eq(wordAudios.id, cmd.entityId), isNull(wordAudios.deletedAt)));
          break;
        }
        case 'example': {
          const p = cmd.example;
          if (!p) throw new Error('patch example hilang pada koreksi tanpa publish');
          await tx
            .update(examples)
            .set({
              sourceSentence: p.sourceSentence,
              targetSentence: p.targetSentence,
              sourceType: p.sourceType,
              notes: p.notes,
              status: nextStatus,
              isVerified: false,
              isCorrected: true,
              updatedBy: cmd.actorId,
              updatedAt: now,
            })
            .where(and(eq(examples.id, cmd.entityId), isNull(examples.deletedAt)));
          break;
        }
        case 'meaning': {
          const p = cmd.meaning;
          if (!p) throw new Error('patch meaning hilang pada koreksi tanpa publish');
          await this.applyMeaningPatch(tx, cmd.entityId, p, cmd.actorId, now, {
            status: nextStatus,
            isVerified: false,
          });
          break;
        }
      }
    });
  }

  /**
   * Tulis patch makna + replace terjemahan (soft-delete lama, insert baru -
   * jejak audit terjaga). Dipakai applyChildCorrection (status dinamis) dan
   * reviewMeaning decision 'correct' (published + verified).
   */
  private async applyMeaningPatch(
    tx: Tx,
    meaningId: string,
    p: MeaningPatch,
    actorId: string,
    now: Date,
    outcome: { status: 'published' | 'pending_review' | 'rejected'; isVerified: boolean },
  ): Promise<void> {
    await tx
      .update(meanings)
      .set({
        wordClassId: p.wordClassId,
        definition: p.definition,
        isHaveDefinition: true,
        isHaveTranslation: p.translations.length > 0,
        status: outcome.status,
        isVerified: outcome.isVerified,
        isCorrected: true,
        updatedBy: actorId,
        updatedAt: now,
      })
      .where(and(eq(meanings.id, meaningId), isNull(meanings.deletedAt)));
    // Hard delete (bukan soft): unique (meaningId, languageId, translationText)
    // akan bentrok saat insert ulang teks yang sama. Audit lewat snapshot
    // old/new data di audit log use-case (pola updateWithRelations).
    await tx.delete(meaningTranslations).where(eq(meaningTranslations.meaningId, meaningId));
    if (p.translations.length > 0) {
      await tx.insert(meaningTranslations).values(
        p.translations.map((t) => ({
          meaningId,
          languageId: t.languageId,
          translationText: t.translationText,
          translationType: t.translationType,
          createdBy: actorId,
        })),
      );
    }
  }

  // Kata: keputusan pada kata ikut memutuskan anak-anaknya (anak yang ikut
  // submit kata mengikuti gerbang kata - lihat childStatusOf word repository)
  private async reviewWord(
    tx: Tx,
    wordId: string,
    cmd: ReviewCommand,
    now: Date,
  ): Promise<{ entityId: string; mergedIntoWordId: string | null }> {
    if (cmd.decision === 'correct') {
      // Isi sudah di-update use case; publishOrMerge agar tidak ada 2 published
      // lemma sama (12-api §8). Kalau sudah soft-deleted oleh merge, skip jejak.
      // Kata yang sudah terverifikasi: jangan timpa verified_by / verified_at.
      //
      // wordAlreadyLive: updateWithRelations sudah published+verified dalam
      // lock yang sama - skip re-publish children kalau tidak ada twin.
      if (cmd.wordAlreadyLive) {
        const merge = await publishOrMergeMeaningsInTx(tx, wordId, cmd.reviewerId, {
          skipPublishIfNoTwin: true,
        });
        if (merge?.mergedIntoWordId) {
          return { entityId: merge.wordId, mergedIntoWordId: merge.mergedIntoWordId };
        }
        return { entityId: wordId, mergedIntoWordId: null };
      }

      const [before] = await tx
        .select({ isVerified: words.isVerified })
        .from(words)
        .where(and(eq(words.id, wordId), isNull(words.deletedAt)))
        .limit(1);
      const merge = await publishOrMergeMeaningsInTx(tx, wordId, cmd.reviewerId);
      if (merge?.mergedIntoWordId) {
        return { entityId: merge.wordId, mergedIntoWordId: merge.mergedIntoWordId };
      }
      if (!before?.isVerified) {
        await tx
          .update(words)
          .set({ verifiedBy: cmd.reviewerId, verifiedAt: now, updatedBy: cmd.reviewerId, updatedAt: now })
          .where(and(eq(words.id, wordId), isNull(words.deletedAt)));
      }
      return { entityId: wordId, mergedIntoWordId: null };
    }

    if (cmd.decision === 'approve') {
      const merge = await publishOrMergeMeaningsInTx(tx, wordId, cmd.reviewerId);
      if (!merge) {
        // Biasanya: kata soft-deleted tanpa twin published (hapus/merge orphan).
        throw new NotFoundError(
          'WORD_NOT_FOUND',
          'Kata kontribusi tidak ditemukan atau sudah dihapus tanpa entri pengganti - tolak antrean ini atau pulihkan kata',
        );
      }
      // publishWordChildren menandai SEMUA foto published. Soft-delete foto
      // yang verifikator tahan (efek null di publik), kecuali sumber merge.
      if (!merge.mergedIntoWordId && cmd.rejectedImageIds?.length) {
        const now = new Date();
        await tx
          .update(wordImages)
          .set({ deletedAt: now, isPrimary: false, isVerified: false })
          .where(
            and(
              inArray(wordImages.id, cmd.rejectedImageIds),
              eq(wordImages.wordId, wordId),
              isNull(wordImages.deletedAt),
            ),
          );
      }
      return { entityId: merge.wordId, mergedIntoWordId: merge.mergedIntoWordId };
    }

    await tx
      .update(words)
      .set({ status: 'rejected', updatedBy: cmd.reviewerId, updatedAt: now })
      .where(and(eq(words.id, wordId), isNull(words.deletedAt)));
    await this.setWordChildrenStatus(tx, wordId, 'rejected', false, cmd.reviewerId, now);
    return { entityId: wordId, mergedIntoWordId: null };
  }

  private async setWordChildrenStatus(
    tx: Tx,
    wordId: string,
    status: 'published' | 'rejected',
    isVerified: boolean,
    reviewerId: string,
    now: Date,
  ): Promise<void> {
    const meaningRows = await tx.select({ id: meanings.id }).from(meanings).where(eq(meanings.wordId, wordId));
    await tx
      .update(meanings)
      .set({ status, isVerified, updatedBy: reviewerId, updatedAt: now })
      .where(eq(meanings.wordId, wordId));
    if (meaningRows.length > 0) {
      await tx
        .update(examples)
        .set({ status, isVerified, updatedBy: reviewerId, updatedAt: now })
        .where(inArray(examples.meaningId, meaningRows.map((m) => m.id)));
    }
    await tx
      .update(pronunciations)
      .set({ status, isVerified, updatedBy: reviewerId, updatedAt: now })
      .where(eq(pronunciations.wordId, wordId));
    // word_images / word_audios tidak punya kolom updated_by/updated_at (lihat schema)
    await tx.update(wordImages).set({ status, isVerified }).where(eq(wordImages.wordId, wordId));
    await tx.update(wordAudios).set({ status, isVerified }).where(eq(wordAudios.wordId, wordId));
  }

  // ponytail: patch koreksi anak tidak memvalidasi FK baru (dialect dsb) -
  // input sudah ULID-validated & hanya verifikator yang bisa memanggil;
  // tambahkan pre-check kalau suatu saat dibuka untuk role lain
  private async reviewPronunciation(tx: Tx, entityId: string, cmd: ReviewCommand, now: Date): Promise<void> {
    const where = and(eq(pronunciations.id, entityId), isNull(pronunciations.deletedAt));
    if (cmd.decision === 'approve') {
      await tx.update(pronunciations).set({ status: 'published', isVerified: true, updatedBy: cmd.reviewerId, updatedAt: now }).where(where);
    } else if (cmd.decision === 'reject') {
      await tx.update(pronunciations).set({ status: 'rejected', isVerified: false, updatedBy: cmd.reviewerId, updatedAt: now }).where(where);
    } else {
      const p = cmd.childPatch?.pronunciation;
      if (!p) throw new Error('childPatch.pronunciation hilang pada decision correct');
      await tx
        .update(pronunciations)
        .set({
          notation: p.notation,
          value: p.value,
          dialectId: p.dialectId,
          audioUrl: p.audioUrl,
          speakerName: p.speakerName,
          notes: p.notes,
          status: 'published',
          isVerified: true,
          isCorrected: true,
          updatedBy: cmd.reviewerId,
          updatedAt: now,
        })
        .where(where);
    }
  }

  // word_images tidak punya updated_by/updated_at (lihat schema) - tanpa param now
  private async reviewWordImage(tx: Tx, entityId: string, cmd: ReviewCommand): Promise<void> {
    const where = and(eq(wordImages.id, entityId), isNull(wordImages.deletedAt));
    if (cmd.decision === 'approve') {
      await tx.update(wordImages).set({ status: 'published', isVerified: true }).where(where);
    } else if (cmd.decision === 'reject') {
      // Soft-delete = hilang dari kata (null di publik); staging ImageKit
      // sudah dihapus di ReviewContributionUseCase.handleStagingImages.
      await tx
        .update(wordImages)
        .set({ deletedAt: new Date(), isPrimary: false, isVerified: false, status: 'rejected' })
        .where(where);
    } else {
      const p = cmd.childPatch?.wordImage;
      if (!p) throw new Error('childPatch.wordImage hilang pada decision correct');
      await tx
        .update(wordImages)
        .set({
          url: p.url,
          providerFileId: p.providerFileId,
          altText: p.altText,
          isPrimary: p.isPrimary,
          status: 'published',
          isVerified: true,
          isCorrected: true,
        })
        .where(where);
    }
  }

  // word_audios tidak punya updated_by/updated_at (lihat schema) - tanpa param now
  private async reviewWordAudio(tx: Tx, entityId: string, cmd: ReviewCommand): Promise<void> {
    const where = and(eq(wordAudios.id, entityId), isNull(wordAudios.deletedAt));
    if (cmd.decision === 'approve') {
      await tx.update(wordAudios).set({ status: 'published', isVerified: true }).where(where);
    } else if (cmd.decision === 'reject') {
      await tx.update(wordAudios).set({ status: 'rejected', isVerified: false }).where(where);
    } else {
      const p = cmd.childPatch?.wordAudio;
      if (!p) throw new Error('childPatch.wordAudio hilang pada decision correct');
      await tx
        .update(wordAudios)
        .set({
          speakerName: p.speakerName,
          dialectId: p.dialectId,
          isPrimary: p.isPrimary,
          status: 'published',
          isVerified: true,
          isCorrected: true,
        })
        .where(where);
    }
  }

  // 17-api-usul-definisi.md: approve → publish + bersihkan placeholder "-"
  // pada kata yang sama (satu tx); reject → status rejected (baris tetap,
  // preseden reviewPronunciation); correct → patch + publish (pola reviewExample).
  private async reviewMeaning(tx: Tx, entityId: string, cmd: ReviewCommand, now: Date): Promise<void> {
    const where = and(eq(meanings.id, entityId), isNull(meanings.deletedAt));

    if (cmd.decision === 'reject') {
      await tx
        .update(meanings)
        .set({ status: 'rejected', isVerified: false, updatedBy: cmd.reviewerId, updatedAt: now })
        .where(where);
      return;
    }

    if (cmd.decision === 'correct') {
      // Koreksi langsung: patch diterapkan lalu langsung tayang (pola
      // reviewExample correct). 'correct' tanpa patch → 409.
      const p = cmd.childPatch?.meaning;
      if (!p) throw new Error('childPatch.meaning hilang pada decision correct');
      await this.applyMeaningPatch(tx, entityId, p, cmd.reviewerId, now, {
        status: 'published',
        isVerified: true,
      });
      return;
    }

    // approve
    const [approved] = await tx
      .update(meanings)
      .set({ status: 'published', isVerified: true, updatedBy: cmd.reviewerId, updatedAt: now })
      .where(where)
      .returning({ wordId: meanings.wordId, isHaveDefinition: meanings.isHaveDefinition });
    if (!approved) return;

    // Placeholder "-" tidak lagi diperlukan begitu definisi nyata tayang.
    // GUARD: hanya bersihkan kalau baris yang di-approve memang definisi
    // nyata (isHaveDefinition=true) - placeholder tidak menghapus placeholder.
    if (approved.isHaveDefinition) {
      await tx
        .update(meanings)
        .set({ deletedAt: now, deletedBy: cmd.reviewerId })
        .where(
          and(
            eq(meanings.wordId, approved.wordId),
            eq(meanings.isHaveDefinition, false),
            eq(meanings.status, 'published'),
            isNull(meanings.deletedAt),
            ne(meanings.id, entityId),
          ),
        );
    }
  }

  private async reviewExample(tx: Tx, entityId: string, cmd: ReviewCommand, now: Date): Promise<void> {
    const where = and(eq(examples.id, entityId), isNull(examples.deletedAt));
    if (cmd.decision === 'approve') {
      await tx.update(examples).set({ status: 'published', isVerified: true, updatedBy: cmd.reviewerId, updatedAt: now }).where(where);
    } else if (cmd.decision === 'reject') {
      await tx.update(examples).set({ status: 'rejected', isVerified: false, updatedBy: cmd.reviewerId, updatedAt: now }).where(where);
    } else {
      const p = cmd.childPatch?.example;
      if (!p) throw new Error('childPatch.example hilang pada decision correct');
      await tx
        .update(examples)
        .set({
          sourceSentence: p.sourceSentence,
          targetSentence: p.targetSentence,
          sourceType: p.sourceType,
          notes: p.notes,
          status: 'published',
          isVerified: true,
          isCorrected: true,
          updatedBy: cmd.reviewerId,
          updatedAt: now,
        })
        .where(where);
    }
  }

  async closePendingForLiveWord(cmd: {
    wordId: string;
    actorId: string;
    forceCloseWord?: boolean;
  }): Promise<ClosedLiveContribution[]> {
    const [word] = await this.db
      .select({
        id: words.id,
        isVerified: words.isVerified,
        deletedAt: words.deletedAt,
      })
      .from(words)
      .where(eq(words.id, cmd.wordId))
      .limit(1);
    if (!word) return [];

    const closeWord =
      cmd.forceCloseWord === true || (word.isVerified === true && word.deletedAt == null);

    return this.db.transaction(async (tx) => {
      const verifiedMeaningIds = tx
        .select({ id: meanings.id })
        .from(meanings)
        .where(
          and(
            eq(meanings.wordId, cmd.wordId),
            eq(meanings.status, 'published'),
            eq(meanings.isVerified, true),
            isNull(meanings.deletedAt),
          ),
        );
      const verifiedPronIds = tx
        .select({ id: pronunciations.id })
        .from(pronunciations)
        .where(
          and(
            eq(pronunciations.wordId, cmd.wordId),
            eq(pronunciations.status, 'published'),
            eq(pronunciations.isVerified, true),
            isNull(pronunciations.deletedAt),
          ),
        );
      const verifiedImageIds = tx
        .select({ id: wordImages.id })
        .from(wordImages)
        .where(
          and(
            eq(wordImages.wordId, cmd.wordId),
            eq(wordImages.status, 'published'),
            eq(wordImages.isVerified, true),
            isNull(wordImages.deletedAt),
          ),
        );
      const verifiedAudioIds = tx
        .select({ id: wordAudios.id })
        .from(wordAudios)
        .where(
          and(
            eq(wordAudios.wordId, cmd.wordId),
            eq(wordAudios.status, 'published'),
            eq(wordAudios.isVerified, true),
            isNull(wordAudios.deletedAt),
          ),
        );
      const verifiedExampleIds = tx
        .select({ id: examples.id })
        .from(examples)
        .innerJoin(meanings, eq(meanings.id, examples.meaningId))
        .where(
          and(
            eq(meanings.wordId, cmd.wordId),
            eq(examples.status, 'published'),
            eq(examples.isVerified, true),
            isNull(examples.deletedAt),
          ),
        );

      const parts: SQL[] = [];
      if (closeWord) {
        const wordMatch = and(eq(contributions.entityType, 'word'), eq(contributions.entityId, cmd.wordId));
        if (wordMatch) parts.push(wordMatch);
      }
      const childParts = [
        and(eq(contributions.entityType, 'meaning'), inArray(contributions.entityId, verifiedMeaningIds)),
        and(eq(contributions.entityType, 'pronunciation'), inArray(contributions.entityId, verifiedPronIds)),
        and(eq(contributions.entityType, 'word_image'), inArray(contributions.entityId, verifiedImageIds)),
        and(eq(contributions.entityType, 'word_audio'), inArray(contributions.entityId, verifiedAudioIds)),
        and(eq(contributions.entityType, 'example'), inArray(contributions.entityId, verifiedExampleIds)),
      ];
      for (const part of childParts) {
        if (part) parts.push(part);
      }
      const entityMatch = parts.length === 1 ? parts[0] : or(...parts);
      if (!entityMatch) return [];

      const pending = await tx
        .select({
          id: contributions.id,
          userId: contributions.userId,
          entityType: contributions.entityType,
          entityId: contributions.entityId,
        })
        .from(contributions)
        .where(and(isNull(contributions.deletedAt), eq(contributions.status, 'pending'), entityMatch));
      if (pending.length === 0) return [];

      const closed = await tx
        .update(contributions)
        .set({ status: 'approved', reopenedBy: null })
        .where(
          and(
            inArray(contributions.id, pending.map((row) => row.id)),
            eq(contributions.status, 'pending'),
            isNull(contributions.deletedAt),
          ),
        )
        .returning({
          id: contributions.id,
          userId: contributions.userId,
          entityType: contributions.entityType,
          entityId: contributions.entityId,
        });
      if (closed.length === 0) return [];

      await tx.insert(contributionReviews).values(
        closed.map((row) => ({
          contributionId: row.id,
          reviewerId: cmd.actorId,
          status: 'approved' as const,
          comment: null,
        })),
      );

      return closed.map((row) => ({
        id: row.id,
        userId: row.userId,
        entityType: row.entityType as ClosedLiveContribution['entityType'],
        entityId: row.entityId,
      }));
    });
  }

  async reopenApprovedWordContributions(wordId: string): Promise<number> {
    const updated = await this.db
      .update(contributions)
      .set({ status: 'pending', reopenedBy: null })
      .where(
        and(
          eq(contributions.entityType, 'word'),
          eq(contributions.entityId, wordId),
          eq(contributions.status, 'approved'),
          isNull(contributions.deletedAt),
        ),
      )
      .returning({ id: contributions.id });
    return updated.length;
  }
}
