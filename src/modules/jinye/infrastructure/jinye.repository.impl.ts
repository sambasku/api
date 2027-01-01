import { entityCommentAudioInsertValues, toEntityCommentAudio } from '@/shared/comment/entity-comment-media';
import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { highestUserRoleSql } from '@/shared/database/highest-user-role-sql';
import { activeSponsorTierSql } from '@/shared/database/active-sponsor-sql';
import {
  publicAccountDisplayName,
  publicAccountName,
} from '@/shared/constants/deleted-account';
import { alias } from 'drizzle-orm/sqlite-core';
import {
  contributions,
  jinye,
  jinyeAskAnswers,
  jinyeCommentRevisions,
  jinyeComments,
  jinyeLemmaLinks,
  jinyeRevisions,
  jinyeViews,
  meaningTranslations,
  meanings,
  users,
  votes,
  words,
} from '@/shared/database/drizzle/schema';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { authorHiddenOnJinye } from '@/shared/database/drizzle/user-block-filter';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  JinyeCommentStatus,
  JinyeStatus,
} from '@/shared/database/drizzle/schema/jinye.schema';
import type {
  JinyeLemmaLinkSource,
  JinyeLemmaLinkStatus,
} from '@/shared/database/drizzle/schema/jinye-lemma-links.schema';
import type {
  Jinye,
  JinyeCirclePage,
  JinyeCircleMe,
  JinyeCircleItem,
  JinyeCircleSlide,
  JinyeViewer,
  JinyeAudio,
  JinyeComment,
  JinyeCommentRevision,
  JinyeLemmaLink,
  JinyeListFilter,
  JinyeMyAnswer,
  JinyeRevision,
  NewJinye,
  NewJinyeComment,
} from '../domain/entities/jinye.entity';
import { toImageRows, toJinyeImages } from '../domain/entities/jinye.entity';
import {
  circleSeenPurgeBefore,
  takeNewestCircleSlides,
} from '../application/utils/circle-slides';
import { tallyJinyeAnswers } from '../application/utils/tally-jinye-answers';
import type { JinyeRepository } from '../domain/repositories/jinye.repository';
import { JINYE_COMMENT_REVISION_CAP } from '../domain/repositories/jinye.repository';

const proposedWords = alias(words, 'jinye_lemma_proposed_words');

type JinyeRow = typeof jinye.$inferSelect;
type JinyeCommentRow = typeof jinyeComments.$inferSelect;

function toAudio(
  row: Pick<
    JinyeRow,
    | 'audioUrl'
    | 'audioMimeType'
    | 'audioFileSize'
    | 'audioDurationMs'
    | 'audioProvider'
    | 'audioProviderFileId'
    | 'audioSha'
  >,
): JinyeAudio | null {
  if (
    typeof row.audioUrl !== 'string' ||
    row.audioUrl.length === 0 ||
    typeof row.audioMimeType !== 'string' ||
    typeof row.audioProvider !== 'string' ||
    typeof row.audioProviderFileId !== 'string'
  ) {
    return null;
  }
  return {
    url: row.audioUrl,
    mimeType: row.audioMimeType,
    fileSize: row.audioFileSize ?? 0,
    durationMs: row.audioDurationMs ?? null,
    provider: row.audioProvider,
    providerFileId: row.audioProviderFileId,
    sha: row.audioSha ?? null,
  };
}

function audioInsertValues(audio: JinyeAudio | null | undefined) {
  if (!audio) {
    return {
      audioUrl: null as string | null,
      audioMimeType: null as string | null,
      audioFileSize: null as number | null,
      audioDurationMs: null as number | null,
      audioProvider: null as string | null,
      audioProviderFileId: null as string | null,
      audioSha: null as string | null,
    };
  }
  return {
    audioUrl: audio.url,
    audioMimeType: audio.mimeType,
    audioFileSize: audio.fileSize,
    audioDurationMs: audio.durationMs,
    audioProvider: audio.provider,
    audioProviderFileId: audio.providerFileId,
    audioSha: audio.sha,
  };
}

const isEditedSql = sql<boolean>`EXISTS (
  SELECT 1 FROM ${jinyeRevisions}
  WHERE ${jinyeRevisions.jinyeId} = ${jinye.id}
)`;

const isCommentEditedSql = sql<boolean>`EXISTS (
  SELECT 1 FROM ${jinyeCommentRevisions}
  WHERE ${jinyeCommentRevisions.commentId} = ${jinyeComments.id}
)`;

function mapJoined(row: {
  jinye: JinyeRow;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  authorDeletedAt: Date | null;
  userRole: string | null;
  sponsorTier?: string | null;
  displayedRoleBadge?: string | null;
  isEdited: boolean;
}): Jinye {
  const deleted = row.authorDeletedAt != null;
  return {
    id: row.jinye.id,
    userId: row.jinye.userId,
    username: publicAccountName(row.username, deleted ? new Date() : null),
    displayName: publicAccountDisplayName(
      row.displayName,
      row.username,
      deleted ? new Date() : null,
    ),
    avatarUrl: deleted ? null : (row.avatarUrl ?? null),
    userRole: deleted ? null : (row.userRole ?? null),
    sponsorTier: deleted ? null : (row.sponsorTier ?? null),
    displayedRoleBadge: deleted ? null : (row.displayedRoleBadge ?? null),
    body: row.jinye.body ?? '',
    bodyOriginal: row.jinye.bodyOriginal ?? null,
    canvasColor: row.jinye.canvasColor ?? null,
    textColor: row.jinye.textColor ?? null,
    images: toJinyeImages(row.jinye.images),
    audio: toAudio(row.jinye),
    repostOfId: row.jinye.repostOfId ?? null,
    quoteBody: row.jinye.quoteBody ?? null,
    askLemma: row.jinye.askLemma ?? null,
    askWordId: row.jinye.askWordId ?? null,
    status: row.jinye.status as JinyeStatus,
    publishedCommentCount: row.jinye.publishedCommentCount ?? 0,
    repostCount: row.jinye.repostCount ?? 0,
    createdAt: row.jinye.createdAt,
    updatedAt: row.jinye.updatedAt ?? null,
    isEdited: !!row.isEdited,
  };
}

function decodeCursor(cursor: string | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const [iso, id] = raw.split('\n');
    if (!iso || !id) return null;
    const createdAt = new Date(iso);
    if (Number.isNaN(createdAt.getTime())) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

function decodeSeenCursor(
  cursor: string | undefined,
): { seenAt: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const [iso, id] = raw.split('\n');
    if (!iso || !id) return null;
    const seenAt = new Date(iso);
    if (Number.isNaN(seenAt.getTime())) return null;
    return { seenAt, id };
  } catch {
    return null;
  }
}

function encodeSeenCursor(seenAt: Date, id: string): string {
  return Buffer.from(`${seenAt.toISOString()}\n${id}`, 'utf8').toString('base64url');
}

function findThumbUrl(images: JinyeRow['images']): string | null {
  const decoded = toJinyeImages(images);
  for (const image of decoded) {
    if (image.publicUrl) return image.publicUrl;
  }
  return null;
}

export function encodeJinyeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}\n${id}`, 'utf8').toString('base64url');
}

export class JinyeRepositoryImpl implements JinyeRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(input: NewJinye): Promise<Jinye> {
    const [row] = await this.db
      .insert(jinye)
      .values({
        ...(input.id ? { id: input.id } : {}),
        userId: input.userId,
        body: input.body,
        bodyOriginal: input.bodyOriginal ?? null,
        canvasColor: input.canvasColor ?? null,
        textColor: input.textColor ?? null,
        images: toImageRows(input.images),
        ...audioInsertValues(input.audio),
        repostOfId: input.repostOfId ?? null,
        quoteBody: input.quoteBody ?? null,
        askLemma: input.askLemma?.trim() || null,
        status: 'published',
      })
      .returning();
    const created = await this.findById(row.id);
    if (!created) throw new Error('jinye create: row missing after insert');
    return created;
  }

  async findById(id: string): Promise<Jinye | null> {
    const rows = await this.db
      .select({
        jinye,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: isEditedSql,
      })
      .from(jinye)
      .leftJoin(users, eq(users.id, jinye.userId))
      .where(eq(jinye.id, id))
      .limit(1);
    const row = rows[0];
    return row ? mapJoined(row) : null;
  }

  async list(filter: JinyeListFilter): Promise<CursorPage<Jinye>> {
    const limit = Math.min(Math.max(filter.limit || 20, 1), 50);
    const cur = decodeCursor(filter.cursor);
    const status = filter.status ?? 'published';
    const conds = [];
    if (status !== 'all') {
      conds.push(eq(jinye.status, status));
    }
    if (filter.userId) {
      conds.push(eq(jinye.userId, filter.userId));
    }
    if (filter.excludeId) {
      conds.push(sql`${jinye.id} <> ${filter.excludeId}`);
    }
    const hideFilter = authorHiddenOnJinye(filter.viewerId, jinye.userId);
    if (hideFilter) conds.push(hideFilter);
    if (filter.wordId) {
      // Satu subquery: distinct via IN, tanpa JOIN (hindari duplikat multi-span).
      conds.push(
        sql`${jinye.id} in (
          select distinct ${jinyeLemmaLinks.jinyeId}
          from ${jinyeLemmaLinks}
          where ${jinyeLemmaLinks.wordId} = ${filter.wordId}
            and ${jinyeLemmaLinks.status} in ('active', 'pending_correction')
            and ${jinyeLemmaLinks.jinyeId} is not null
        )`,
      );
    }
    // Hide repost/quote jika original hilang (bukan published).
    conds.push(
      sql`(${jinye.repostOfId} is null or exists (
        select 1 from ${jinye} as orig
        where orig.id = ${jinye.repostOfId} and orig.status = 'published'
      ))`,
    );
    if (cur) {
      conds.push(
        sql`(${jinye.createdAt} < ${cur.createdAt} or (${jinye.createdAt} = ${cur.createdAt} and ${jinye.id} < ${cur.id}))`,
      );
    }

    const rows = await this.db
      .select({
        jinye,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: isEditedSql,
      })
      .from(jinye)
      .leftJoin(users, eq(users.id, jinye.userId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(jinye.createdAt), desc(jinye.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit).map(mapJoined);
    const last = page[page.length - 1];
    return {
      items: page,
      nextCursor:
        hasMore && last ? encodeJinyeCursor(last.createdAt, last.id) : null,
      hasMore,
    };
  }

  async findLatestCreatedAtByUser(userId: string): Promise<Date | null> {
    return this.findLatestQuotaConsumingCreatedAtByUser(userId);
  }

  async findLatestQuotaConsumingCreatedAtByUser(
    userId: string,
  ): Promise<Date | null> {
    const rows = await this.db
      .select({ createdAt: jinye.createdAt })
      .from(jinye)
      .where(
        and(
          eq(jinye.userId, userId),
          // Original ATAU quote (ada quote_body). Repost polos diabaikan.
          sql`(${jinye.repostOfId} is null or ${jinye.quoteBody} is not null)`,
        ),
      )
      .orderBy(desc(jinye.createdAt))
      .limit(1);
    return rows[0]?.createdAt ?? null;
  }

  async updateBody(input: {
    id: string;
    editorId: string;
    body: string;
    bodyOriginal: string | null;
  }): Promise<Jinye | null> {
    const MAX_REVISIONS = 50;
    const updatedId = await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(jinye)
        .where(and(eq(jinye.id, input.id), eq(jinye.status, 'published')))
        .limit(1);
      if (!existing) return null;

      const bodyChanged = (existing.body ?? '') !== input.body;
      const originalChanged =
        (existing.bodyOriginal ?? null) !== input.bodyOriginal;
      // Tidak ada perubahan teks: jangan UPDATE updatedAt / tulis revisi.
      if (!bodyChanged && !originalChanged) {
        return input.id;
      }

      if (bodyChanged) {
        await tx.insert(jinyeRevisions).values({
          jinyeId: input.id,
          editorId: input.editorId,
          body: existing.body ?? '',
        });
        const all = await tx
          .select({ id: jinyeRevisions.id })
          .from(jinyeRevisions)
          .where(eq(jinyeRevisions.jinyeId, input.id))
          .orderBy(asc(jinyeRevisions.createdAt), asc(jinyeRevisions.id));
        if (all.length > MAX_REVISIONS) {
          const dropIds = all
            .slice(0, all.length - MAX_REVISIONS)
            .map((row) => row.id);
          if (dropIds.length > 0) {
            await tx
              .delete(jinyeRevisions)
              .where(inArray(jinyeRevisions.id, dropIds));
          }
        }
      }

      await tx
        .update(jinye)
        .set({
          body: input.body,
          bodyOriginal: input.bodyOriginal,
          updatedAt: new Date(),
        })
        .where(eq(jinye.id, input.id));
      return input.id;
    });
    if (!updatedId) return null;
    return this.findById(updatedId);
  }

  async listRevisions(jinyeId: string): Promise<JinyeRevision[]> {
    const rows = await this.db
      .select()
      .from(jinyeRevisions)
      .where(eq(jinyeRevisions.jinyeId, jinyeId))
      .orderBy(desc(jinyeRevisions.createdAt), desc(jinyeRevisions.id));
    return rows.map((r) => ({
      id: r.id,
      jinyeId: r.jinyeId,
      editorId: r.editorId,
      body: r.body,
      createdAt: r.createdAt,
    }));
  }

  async markLemmaLinksStale(jinyeId: string): Promise<number> {
    const rows = await this.db
      .update(jinyeLemmaLinks)
      .set({
        status: 'stale',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jinyeLemmaLinks.jinyeId, jinyeId),
          sql`${jinyeLemmaLinks.commentId} is null`,
          sql`${jinyeLemmaLinks.status} in ('active', 'pending_correction')`,
        ),
      )
      .returning({ id: jinyeLemmaLinks.id });
    return rows.length;
  }

  async markCommentLemmaLinksStale(commentId: string): Promise<number> {
    const rows = await this.db
      .update(jinyeLemmaLinks)
      .set({
        status: 'stale',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jinyeLemmaLinks.commentId, commentId),
          sql`${jinyeLemmaLinks.status} in ('active', 'pending_correction')`,
        ),
      )
      .returning({ id: jinyeLemmaLinks.id });
    return rows.length;
  }

  async findPlainRepostByUser(
    originalId: string,
    userId: string,
  ): Promise<Jinye | null> {
    const [row] = await this.db
      .select({ id: jinye.id })
      .from(jinye)
      .where(
        and(
          eq(jinye.repostOfId, originalId),
          eq(jinye.userId, userId),
          eq(jinye.status, 'published'),
          sql`${jinye.quoteBody} is null`,
        ),
      )
      .limit(1);
    if (!row) return null;
    return this.findById(row.id);
  }

  async adjustRepostCount(jinyeId: string, delta: number): Promise<void> {
    await this.db
      .update(jinye)
      .set({
        repostCount: sql`max(0, ${jinye.repostCount} + ${delta})`,
        updatedAt: new Date(),
      })
      .where(eq(jinye.id, jinyeId));
  }

  async markDeletedByAuthor(id: string, actorId: string): Promise<boolean> {
    const updated = await this.db
      .update(jinye)
      .set({
        status: 'deleted_by_author',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jinye.id, id),
          eq(jinye.userId, actorId),
          sql`${jinye.status} in ('published', 'archived')`,
        ),
      )
      .returning({ id: jinye.id });
    if (updated.length > 0) {
      await this.clearPinnedIf(id);
    }
    return updated.length > 0;
  }

  async takedown(id: string, actorId: string): Promise<Jinye | null> {
    const updated = await this.db
      .update(jinye)
      .set({
        status: 'taken_down',
        takenDownBy: actorId,
        takenDownAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(jinye.id, id), eq(jinye.status, 'published')))
      .returning({ id: jinye.id });
    if (updated.length === 0) return null;
    await this.clearPinnedIf(id);
    return this.findById(id);
  }

  async setStatus(input: {
    id: string;
    userId: string;
    from: 'published' | 'archived';
    to: 'published' | 'archived';
  }): Promise<Jinye | null> {
    const updated = await this.db
      .update(jinye)
      .set({
        status: input.to,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jinye.id, input.id),
          eq(jinye.userId, input.userId),
          eq(jinye.status, input.from),
        ),
      )
      .returning({ id: jinye.id });
    if (updated.length === 0) return null;
    return this.findById(input.id);
  }

  async getPinnedJinyeId(userId: string): Promise<string | null> {
    const rows = await this.db
      .select({ pinnedJinyeId: users.pinnedJinyeId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return rows[0]?.pinnedJinyeId ?? null;
  }

  async setPinnedJinyeId(
    userId: string,
    jinyeId: string | null,
  ): Promise<void> {
    await this.db
      .update(users)
      .set({
        pinnedJinyeId: jinyeId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  }

  async clearPinnedIf(jinyeId: string): Promise<void> {
    await this.db
      .update(users)
      .set({
        pinnedJinyeId: null,
        updatedAt: new Date(),
      })
      .where(eq(users.pinnedJinyeId, jinyeId));
  }

  async setAudio(input: { id: string; audio: JinyeAudio }): Promise<Jinye | null> {
    const updated = await this.db
      .update(jinye)
      .set({
        ...audioInsertValues(input.audio),
        updatedAt: new Date(),
      })
      .where(eq(jinye.id, input.id))
      .returning({ id: jinye.id });
    if (updated.length === 0) return null;
    return this.findById(input.id);
  }

  async createComment(input: NewJinyeComment): Promise<JinyeComment> {
    const [row] = await this.db
      .insert(jinyeComments)
      .values({
        jinyeId: input.jinyeId,
        parentId: input.parentId ?? null,
        userId: input.userId,
        body: input.body,
        bodyOriginal: input.bodyOriginal ?? null,
        stickerId: input.stickerId ?? null,
        ...entityCommentAudioInsertValues(input.audio),
        images: toImageRows(input.images ?? []),
        status: 'published',
      })
      .returning();
    const created = await this.findCommentById(row.id);
    if (!created) throw new Error('jinye comment create: row missing after insert');
    return created;
  }

  async findCommentById(id: string): Promise<JinyeComment | null> {
    const rows = await this.db
      .select({
        comment: jinyeComments,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: isCommentEditedSql,
      })
      .from(jinyeComments)
      .leftJoin(users, eq(users.id, jinyeComments.userId))
      .where(eq(jinyeComments.id, id))
      .limit(1);
    const row = rows[0];
    return row ? mapCommentJoined(row) : null;
  }

  async listCommentsByJinyeId(
    jinyeId: string,
    viewerId?: string | null,
  ): Promise<JinyeComment[]> {
    const conditions = [
      eq(jinyeComments.jinyeId, jinyeId),
      eq(jinyeComments.status, 'published'),
    ];
    const hideFilter = authorHiddenOnJinye(viewerId, jinyeComments.userId);
    if (hideFilter) conditions.push(hideFilter);

    const rows = await this.db
      .select({
        comment: jinyeComments,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authorDeletedAt: users.deletedAt,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        isEdited: isCommentEditedSql,
      })
      .from(jinyeComments)
      .leftJoin(users, eq(users.id, jinyeComments.userId))
      .where(and(...conditions))
      .orderBy(desc(jinyeComments.createdAt), desc(jinyeComments.id));

    return rows.map(mapCommentJoined);
  }

  async listDistinctCommenterUserIds(jinyeId: string): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ userId: jinyeComments.userId })
      .from(jinyeComments)
      .where(
        and(
          eq(jinyeComments.jinyeId, jinyeId),
          eq(jinyeComments.status, 'published'),
        ),
      );
    return rows.map((r) => r.userId);
  }

  async updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
    bodyOriginal: string | null;
  }): Promise<JinyeComment | null> {
    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          body: jinyeComments.body,
          bodyOriginal: jinyeComments.bodyOriginal,
        })
        .from(jinyeComments)
        .where(
          and(
            eq(jinyeComments.id, input.commentId),
            eq(jinyeComments.userId, input.editorId),
            eq(jinyeComments.status, 'published'),
          ),
        )
        .limit(1);
      if (!current) return null;

      const sameBody = current.body === input.body;
      const sameOriginal =
        (current.bodyOriginal ?? null) === (input.bodyOriginal ?? null);
      if (sameBody && sameOriginal) {
        return input.commentId;
      }

      if (!sameBody) {
        await tx.insert(jinyeCommentRevisions).values({
          commentId: input.commentId,
          editorId: input.editorId,
          body: current.body,
          createdAt: now,
        });
        const revisions = await tx
          .select({ id: jinyeCommentRevisions.id })
          .from(jinyeCommentRevisions)
          .where(eq(jinyeCommentRevisions.commentId, input.commentId))
          .orderBy(desc(jinyeCommentRevisions.createdAt));
        const excess = revisions.slice(JINYE_COMMENT_REVISION_CAP);
        if (excess.length > 0) {
          await tx
            .delete(jinyeCommentRevisions)
            .where(inArray(jinyeCommentRevisions.id, excess.map((r) => r.id)));
        }
      }

      const [row] = await tx
        .update(jinyeComments)
        .set({
          body: input.body,
          bodyOriginal: input.bodyOriginal,
          updatedAt: now,
        })
        .where(
          and(
            eq(jinyeComments.id, input.commentId),
            eq(jinyeComments.userId, input.editorId),
            eq(jinyeComments.status, 'published'),
          ),
        )
        .returning({ id: jinyeComments.id });
      return row?.id ?? null;
    });
    if (!updated) return null;
    return this.findCommentById(updated);
  }

  async updateAskAnswerCommentText(input: {
    commentId: string;
    editorId: string;
    body: string;
    bodyOriginal: string | null;
  }): Promise<JinyeComment | null> {
    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          body: jinyeComments.body,
          bodyOriginal: jinyeComments.bodyOriginal,
        })
        .from(jinyeComments)
        .where(
          and(
            eq(jinyeComments.id, input.commentId),
            eq(jinyeComments.status, 'published'),
          ),
        )
        .limit(1);
      if (!current) return null;

      const sameBody = current.body === input.body;
      const sameOriginal =
        (current.bodyOriginal ?? null) === (input.bodyOriginal ?? null);
      if (sameBody && sameOriginal) {
        return input.commentId;
      }

      if (!sameBody) {
        await tx.insert(jinyeCommentRevisions).values({
          commentId: input.commentId,
          editorId: input.editorId,
          body: current.body,
          createdAt: now,
        });
        const revisions = await tx
          .select({ id: jinyeCommentRevisions.id })
          .from(jinyeCommentRevisions)
          .where(eq(jinyeCommentRevisions.commentId, input.commentId))
          .orderBy(desc(jinyeCommentRevisions.createdAt));
        const excess = revisions.slice(JINYE_COMMENT_REVISION_CAP);
        if (excess.length > 0) {
          await tx
            .delete(jinyeCommentRevisions)
            .where(inArray(jinyeCommentRevisions.id, excess.map((r) => r.id)));
        }
      }

      const [row] = await tx
        .update(jinyeComments)
        .set({
          body: input.body,
          bodyOriginal: input.bodyOriginal,
          updatedAt: now,
        })
        .where(
          and(
            eq(jinyeComments.id, input.commentId),
            eq(jinyeComments.status, 'published'),
          ),
        )
        .returning({ id: jinyeComments.id });
      return row?.id ?? null;
    });
    if (!updated) return null;
    return this.findCommentById(updated);
  }

  async listCommentRevisions(
    commentId: string,
  ): Promise<JinyeCommentRevision[]> {
    const rows = await this.db
      .select()
      .from(jinyeCommentRevisions)
      .where(eq(jinyeCommentRevisions.commentId, commentId))
      .orderBy(desc(jinyeCommentRevisions.createdAt));
    return rows.map((r) => ({
      id: r.id,
      commentId: r.commentId,
      editorId: r.editorId,
      body: r.body,
      createdAt: r.createdAt,
    }));
  }

  async markCommentDeletedByAuthor(id: string, actorId: string): Promise<boolean> {
    const updated = await this.db
      .update(jinyeComments)
      .set({
        status: 'deleted_by_author',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jinyeComments.id, id),
          eq(jinyeComments.userId, actorId),
          eq(jinyeComments.status, 'published'),
        ),
      )
      .returning({ id: jinyeComments.id });
    return updated.length > 0;
  }

  async takedownComment(id: string, actorId: string): Promise<boolean> {
    const updated = await this.db
      .update(jinyeComments)
      .set({
        status: 'taken_down',
        takenDownBy: actorId,
        takenDownAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(eq(jinyeComments.id, id), eq(jinyeComments.status, 'published')),
      )
      .returning({ id: jinyeComments.id });
    return updated.length > 0;
  }

  async incrementPublishedCommentCount(jinyeId: string, delta: number): Promise<void> {
    await this.db
      .update(jinye)
      .set({
        publishedCommentCount: sql`max(0, ${jinye.publishedCommentCount} + ${delta})`,
        updatedAt: new Date(),
      })
      .where(eq(jinye.id, jinyeId));
  }

  async createLemmaLink(input: {
    jinyeId?: string | null;
    commentId?: string | null;
    start: number;
    end: number;
    wordId: string;
    source: JinyeLemmaLinkSource;
    status?: JinyeLemmaLinkStatus;
  }): Promise<JinyeLemmaLink> {
    const [row] = await this.db
      .insert(jinyeLemmaLinks)
      .values({
        jinyeId: input.jinyeId ?? null,
        commentId: input.commentId ?? null,
        start: input.start,
        end: input.end,
        wordId: input.wordId,
        source: input.source,
        status: input.status ?? 'active',
      })
      .returning({ id: jinyeLemmaLinks.id });
    const created = await this.findLemmaLinkById(row.id);
    if (!created) throw new Error('jinye lemma link missing after insert');
    return created;
  }

  async findLemmaLinkById(id: string): Promise<JinyeLemmaLink | null> {
    const rows = await this.db
      .select({
        link: jinyeLemmaLinks,
        lemma: words.lemma,
        proposedLemma: proposedWords.lemma,
      })
      .from(jinyeLemmaLinks)
      .leftJoin(words, eq(words.id, jinyeLemmaLinks.wordId))
      .leftJoin(
        proposedWords,
        eq(proposedWords.id, jinyeLemmaLinks.proposedWordId),
      )
      .where(eq(jinyeLemmaLinks.id, id))
      .limit(1);
    const row = rows[0];
    return row ? mapLemmaLink(row) : null;
  }

  async listLemmaLinksByJinyeId(jinyeId: string): Promise<JinyeLemmaLink[]> {
    const rows = await this.db
      .select({
        link: jinyeLemmaLinks,
        lemma: words.lemma,
        proposedLemma: proposedWords.lemma,
      })
      .from(jinyeLemmaLinks)
      .leftJoin(words, eq(words.id, jinyeLemmaLinks.wordId))
      .leftJoin(
        proposedWords,
        eq(proposedWords.id, jinyeLemmaLinks.proposedWordId),
      )
      .where(
        and(
          eq(jinyeLemmaLinks.jinyeId, jinyeId),
          sql`${jinyeLemmaLinks.status} in ('active', 'pending_correction')`,
        ),
      )
      .orderBy(asc(jinyeLemmaLinks.start), asc(jinyeLemmaLinks.id));
    return rows.map(mapLemmaLink);
  }

  async listActiveLemmaLinksForTarget(input: {
    jinyeId?: string | null;
    commentId?: string | null;
  }): Promise<JinyeLemmaLink[]> {
    const conds = [
      sql`${jinyeLemmaLinks.status} in ('active', 'pending_correction')`,
    ];
    if (input.commentId) {
      conds.push(eq(jinyeLemmaLinks.commentId, input.commentId));
    } else if (input.jinyeId) {
      conds.push(eq(jinyeLemmaLinks.jinyeId, input.jinyeId));
      conds.push(sql`${jinyeLemmaLinks.commentId} is null`);
    }
    const rows = await this.db
      .select({
        link: jinyeLemmaLinks,
        lemma: words.lemma,
        proposedLemma: proposedWords.lemma,
      })
      .from(jinyeLemmaLinks)
      .leftJoin(words, eq(words.id, jinyeLemmaLinks.wordId))
      .leftJoin(
        proposedWords,
        eq(proposedWords.id, jinyeLemmaLinks.proposedWordId),
      )
      .where(and(...conds))
      .orderBy(asc(jinyeLemmaLinks.start), asc(jinyeLemmaLinks.id));
    return rows.map(mapLemmaLink);
  }

  async updateLemmaLink(
    id: string,
    patch: {
      wordId?: string;
      status?: JinyeLemmaLinkStatus;
      source?: JinyeLemmaLinkSource;
      proposedWordId?: string | null;
      proposedBy?: string | null;
      reviewedBy?: string | null;
      reviewedAt?: Date | null;
    },
  ): Promise<JinyeLemmaLink | null> {
    const updated = await this.db
      .update(jinyeLemmaLinks)
      .set({
        ...(patch.wordId !== undefined ? { wordId: patch.wordId } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.source !== undefined ? { source: patch.source } : {}),
        ...(patch.proposedWordId !== undefined
          ? { proposedWordId: patch.proposedWordId }
          : {}),
        ...(patch.proposedBy !== undefined
          ? { proposedBy: patch.proposedBy }
          : {}),
        ...(patch.reviewedBy !== undefined
          ? { reviewedBy: patch.reviewedBy }
          : {}),
        ...(patch.reviewedAt !== undefined
          ? { reviewedAt: patch.reviewedAt }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(jinyeLemmaLinks.id, id))
      .returning({ id: jinyeLemmaLinks.id });
    if (updated.length === 0) return null;
    return this.findLemmaLinkById(id);
  }

  async deleteLemmaLink(id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(jinyeLemmaLinks)
      .where(eq(jinyeLemmaLinks.id, id))
      .returning({ id: jinyeLemmaLinks.id });
    return deleted.length > 0;
  }

  async listCircles(input: {
    viewerId?: string | null;
    limit: number;
    now?: Date;
    ttlHours?: number;
  }): Promise<JinyeCirclePage> {
    const now = input.now ?? new Date();
    const ttlHours = input.ttlHours ?? 24;
    const cutoff = new Date(now.getTime() - ttlHours * 60 * 60 * 1000);
    // Raw SQL `${Date}` binds ISO string; Turso `created_at` is unix int →
    // comparison always false. Use gte() (column mapper) + unix seconds in
    // raw fragments.
    const cutoffSec = Math.floor(cutoff.getTime() / 1000);
    const totalLimit = Math.min(Math.max(input.limit, 1), 50);
    const viewerId = input.viewerId ?? null;

    // api#142 #9: latest-per-user via window (1 scan jendela 24 jam), bukan
    // NOT EXISTS korelatif per baris. Wire sama: 1 jinye terbaru / user.
    const circleLatestJoin = sql`inner join (
      select id from (
        select jwin.id as id,
          row_number() over (
            partition by jwin.user_id
            order by jwin.created_at desc, jwin.id desc
          ) as rn
        from ${jinye} as jwin
        where jwin.status = 'published'
          and jwin.created_at >= ${cutoffSec}
          and (
            jwin.repost_of_id is null
            or exists (
              select 1 from ${jinye} as orig
              where orig.id = jwin.repost_of_id
                and orig.status = 'published'
            )
          )
      ) where rn = 1
    ) as circle_latest on circle_latest.id = ${jinye.id}`;

    let me: JinyeCircleMe | null = null;
    if (viewerId) {
      const mine = await this.db
        .select({
          userId: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          deletedAt: users.deletedAt,
          jinyeId: jinye.id,
          createdAt: jinye.createdAt,
          images: jinye.images,
        })
        .from(users)
        .leftJoin(
          jinye,
          and(
            eq(jinye.userId, users.id),
            // Latest among viewer’s window rows (sama semantik NOT EXISTS lama).
            sql`${jinye.id} in (
              select id from (
                select jme.id as id,
                  row_number() over (
                    order by jme.created_at desc, jme.id desc
                  ) as rn
                from ${jinye} as jme
                where jme.user_id = ${viewerId}
                  and jme.status = 'published'
                  and jme.created_at >= ${cutoffSec}
                  and (
                    jme.repost_of_id is null
                    or exists (
                      select 1 from ${jinye} as orig
                      where orig.id = jme.repost_of_id
                        and orig.status = 'published'
                    )
                  )
              ) where rn = 1
            )`,
          ),
        )
        .where(eq(users.id, viewerId))
        .limit(1);
      const row = mine[0];
      if (row) {
        const deleted = row.deletedAt != null;
        me = {
          userId: row.userId,
          username: publicAccountName(row.username, deleted ? new Date() : null),
          displayName: publicAccountDisplayName(
            row.displayName,
            row.username,
            deleted ? new Date() : null,
          ),
          avatarUrl: deleted ? null : (row.avatarUrl ?? null),
          jinyeId: row.jinyeId ?? null,
          createdAt: row.createdAt ?? null,
          thumbUrl: row.images ? findThumbUrl(row.images) : null,
          seen: true,
          slides: [],
        };
      }
    }

    const othersLimit = viewerId ? Math.max(totalLimit - 1, 0) : totalLimit;
    if (othersLimit === 0) {
      return this.attachCircleSlides({ me, items: [], cutoff, viewerId });
    }

    const othersConds = [] as ReturnType<typeof sql>[];
    if (viewerId) othersConds.push(sql`${jinye.userId} <> ${viewerId}`);
    const circleHideFilter = authorHiddenOnJinye(viewerId, jinye.userId);
    if (circleHideFilter) othersConds.push(circleHideFilter);
    const othersWhere =
      othersConds.length > 0 ? sql`where ${and(...othersConds)}` : sql``;

    // Raw join window - drizzle from()+join() tidak ekspresif untuk CTE ini.
    const others = await this.db.all<{
      user_id: string;
      username: string;
      display_name: string | null;
      avatar_url: string | null;
      deleted_at: number | Date | null;
      jinye_id: string;
      created_at: number | Date;
      images: unknown;
      seen_at: number | Date | null;
    }>(sql`
      select
        ${users.id} as user_id,
        ${users.username} as username,
        ${users.displayName} as display_name,
        ${users.avatarUrl} as avatar_url,
        ${users.deletedAt} as deleted_at,
        ${jinye.id} as jinye_id,
        ${jinye.createdAt} as created_at,
        ${jinye.images} as images,
        ${jinyeViews.seenAt} as seen_at
      from ${jinye}
      ${circleLatestJoin}
      inner join ${users} on ${users.id} = ${jinye.userId}
      left join ${jinyeViews} on ${
        viewerId
          ? sql`${jinyeViews.jinyeId} = ${jinye.id} and ${jinyeViews.viewerId} = ${viewerId}`
          : sql`1 = 0`
      }
      ${othersWhere}
      order by
        case when ${jinyeViews.seenAt} is null then 0 else 1 end,
        ${jinye.createdAt} desc,
        ${jinye.id} desc
      limit ${othersLimit}
    `);

    const items: JinyeCircleItem[] = others.map((row) => {
      const deleted = row.deleted_at != null;
      const createdAt =
        row.created_at instanceof Date
          ? row.created_at
          : new Date(
              typeof row.created_at === 'number' && row.created_at < 1e12
                ? row.created_at * 1000
                : Number(row.created_at),
            );
      return {
        userId: row.user_id,
        username: publicAccountName(row.username, deleted ? new Date() : null),
        displayName: publicAccountDisplayName(
          row.display_name,
          row.username,
          deleted ? new Date() : null,
        ),
        avatarUrl: deleted ? null : (row.avatar_url ?? null),
        jinyeId: row.jinye_id,
        createdAt,
        thumbUrl: findThumbUrl(row.images as never),
        seen: viewerId ? row.seen_at != null : false,
        slides: [],
      };
    });

    return this.attachCircleSlides({ me, items, cutoff, viewerId });
  }

  /** Satu query untuk semua slide ring yang sudah dipilih. Bukan satu query per user. */
  private async attachCircleSlides(input: {
    me: JinyeCircleMe | null;
    items: JinyeCircleItem[];
    cutoff: Date;
    viewerId: string | null;
  }): Promise<JinyeCirclePage> {
    const userIds = [
      ...(input.me ? [input.me.userId] : []),
      ...input.items.map((item) => item.userId),
    ];
    if (userIds.length === 0) return { me: input.me, items: input.items };

    const rows = await this.db
      .select({
        userId: jinye.userId,
        jinyeId: jinye.id,
        createdAt: jinye.createdAt,
        seenAt: jinyeViews.seenAt,
      })
      .from(jinye)
      .leftJoin(
        jinyeViews,
        input.viewerId
          ? and(
              eq(jinyeViews.jinyeId, jinye.id),
              eq(jinyeViews.viewerId, input.viewerId),
            )
          : sql`1 = 0`,
      )
      .where(
        and(
          inArray(jinye.userId, userIds),
          eq(jinye.status, 'published'),
          gte(jinye.createdAt, input.cutoff),
          sql`(${jinye.repostOfId} is null or exists (
            select 1 from ${jinye} as orig
            where orig.id = ${jinye.repostOfId}
              and orig.status = 'published'
          ))`,
        ),
      );

    const grouped = new Map<string, { id: string; createdAt: Date; seen: boolean }[]>();
    for (const row of rows) {
      const list = grouped.get(row.userId) ?? [];
      list.push({
        id: row.jinyeId,
        createdAt: row.createdAt,
        seen: input.viewerId ? row.seenAt != null : false,
      });
      grouped.set(row.userId, list);
    }

    const slidesFor = (userId: string, fallback: JinyeCircleSlide | null) => {
      const kept = takeNewestCircleSlides(grouped.get(userId) ?? []).map((row) => ({
        jinyeId: row.id,
        createdAt: row.createdAt,
        seen: row.seen,
      }));
      if (kept.length > 0) return kept;
      return fallback ? [fallback] : [];
    };

    const me = input.me
      ? {
          ...input.me,
          slides: slidesFor(
            input.me.userId,
            input.me.jinyeId && input.me.createdAt
              ? {
                  jinyeId: input.me.jinyeId,
                  createdAt: input.me.createdAt,
                  seen: true,
                }
              : null,
          ),
        }
      : null;

    const items = input.items.map((item) => {
      const slides = slidesFor(item.userId, {
        jinyeId: item.jinyeId,
        createdAt: item.createdAt,
        seen: item.seen,
      });
      return {
        ...item,
        slides,
        seen: input.viewerId ? slides.every((slide) => slide.seen) : false,
      };
    });

    return { me, items };
  }

  async markViewed(input: {
    viewerId: string;
    jinyeId: string;
    seenAt?: Date;
    now?: Date;
    ttlHours?: number;
  }): Promise<'recorded' | 'noop' | 'missing'> {
    // Select tipis (bukan findById JOIN penuh) - path view sangat ramai.
    const [row] = await this.db
      .select({ userId: jinye.userId, status: jinye.status })
      .from(jinye)
      .where(eq(jinye.id, input.jinyeId))
      .limit(1);
    if (!row || row.status !== 'published') return 'missing';
    if (row.userId === input.viewerId) return 'noop';
    const now = input.now ?? new Date();

    const inserted = await this.db
      .insert(jinyeViews)
      .values({
        viewerId: input.viewerId,
        jinyeId: input.jinyeId,
        seenAt: input.seenAt ?? now,
      })
      .onConflictDoNothing({
        target: [jinyeViews.viewerId, jinyeViews.jinyeId],
      })
      .returning({ id: jinyeViews.id });
    return inserted.length > 0 ? 'recorded' : 'noop';
  }

  async listViewers(input: {
    jinyeId: string;
    limit: number;
    cursor?: string;
  }): Promise<CursorPage<JinyeViewer>> {
    const limit = Math.min(Math.max(input.limit || 20, 1), 50);
    const cur = decodeSeenCursor(input.cursor);
    const viewerConds = [eq(jinyeViews.jinyeId, input.jinyeId)];
    if (cur) {
      viewerConds.push(
        sql`(${jinyeViews.seenAt} < ${cur.seenAt} or (${jinyeViews.seenAt} = ${cur.seenAt} and ${jinyeViews.id} < ${cur.id}))`,
      );
    }

    const rows = await this.db
      .select({
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        deletedAt: users.deletedAt,
        seenAt: jinyeViews.seenAt,
        id: jinyeViews.id,
      })
      .from(jinyeViews)
      .innerJoin(users, eq(users.id, jinyeViews.viewerId))
      .where(and(...viewerConds))
      .orderBy(desc(jinyeViews.seenAt), desc(jinyeViews.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const items: JinyeViewer[] = pageRows.map((row) => {
      const deleted = row.deletedAt != null;
      return {
        userId: row.userId,
        username: publicAccountName(row.username, deleted ? new Date() : null),
        displayName: publicAccountDisplayName(
          row.displayName,
          row.username,
          deleted ? new Date() : null,
        ),
        avatarUrl: deleted ? null : (row.avatarUrl ?? null),
        seenAt: row.seenAt,
      };
    });
    const last = pageRows[pageRows.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? encodeSeenCursor(last.seenAt, last.id) : null,
      hasMore,
    };
  }

  async countViewers(jinyeId: string): Promise<number> {
    const rows = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(jinyeViews)
      .where(eq(jinyeViews.jinyeId, jinyeId));
    return Number(rows[0]?.count ?? 0);
  }

  /**
   * Viewers persist melewati window circle 24 jam. Cron hanya membersihkan
   * row yang Jinye-nya sudah tidak `published` (arsip/takedown/hapus).
   * `cutoff` dipertahankan di signature cron lama, tidak dipakai untuk TTL.
   */
  async purgeExpiredViews(input: { cutoff: Date }): Promise<number> {
    void input.cutoff;
    // Tanpa alias(): di sql`` Drizzle hanya emit nama alias, bukan
    // `jinye as alias` -> "no such table: jinye_view_target".
    const deleted = await this.db
      .delete(jinyeViews)
      .where(
        sql`exists (
          select 1 from ${jinye}
          where ${jinye.id} = ${jinyeViews.jinyeId}
            and ${jinye.status} <> 'published'
        )`,
      )
      .returning({ id: jinyeViews.id });
    return deleted.length;
  }

  /** Saat author buat Jinye baru: reset viewers Jinye lama miliknya. */
  async purgeViewsForAuthorExcept(
    authorId: string,
    exceptJinyeId: string,
  ): Promise<number> {
    const deleted = await this.db
      .delete(jinyeViews)
      .where(
        sql`${jinyeViews.jinyeId} in (
          select ${jinye.id} from ${jinye}
          where ${jinye.userId} = ${authorId}
            and ${jinye.id} <> ${exceptJinyeId}
            and ${jinye.createdAt} < ${circleSeenPurgeBefore()}
        )`,
      )
      .returning({ id: jinyeViews.id });
    return deleted.length;
  }

  async summarizeViewerAnswers(input: {
    jinyeId: string;
    userId: string;
  }): Promise<JinyeMyAnswer | null> {
    const rows = await this.db
      .select({
        status: meanings.status,
        isVerified: meanings.isVerified,
      })
      .from(jinyeAskAnswers)
      .innerJoin(meanings, eq(meanings.id, jinyeAskAnswers.meaningId))
      .where(
        and(
          eq(jinyeAskAnswers.jinyeId, input.jinyeId),
          eq(jinyeAskAnswers.userId, input.userId),
          isNull(meanings.deletedAt),
        ),
      );
    return tallyJinyeAnswers(rows);
  }

  async countUserAskAnswers(jinyeId: string, userId: string): Promise<number> {
    const rows = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(jinyeAskAnswers)
      .where(
        and(eq(jinyeAskAnswers.jinyeId, jinyeId), eq(jinyeAskAnswers.userId, userId)),
      );
    return Number(rows[0]?.count ?? 0);
  }

  async listPublishedMeaningDefinitions(wordId: string): Promise<string[]> {
    const rows = await this.db
      .select({ definition: meanings.definition })
      .from(meanings)
      .where(
        and(
          eq(meanings.wordId, wordId),
          eq(meanings.status, 'published'),
          isNull(meanings.deletedAt),
        ),
      );
    return rows.map((r) => r.definition);
  }

  async listVerifiedMeaningDefinitions(wordId: string): Promise<string[]> {
    const rows = await this.db
      .select({ definition: meanings.definition })
      .from(meanings)
      .where(
        and(
          eq(meanings.wordId, wordId),
          eq(meanings.status, 'published'),
          eq(meanings.isVerified, true),
          isNull(meanings.deletedAt),
        ),
      );
    return rows.map((r) => r.definition);
  }

  async findMeaningByDefinition(
    wordId: string,
    definition: string,
  ): Promise<{ id: string; isVerified: boolean } | null> {
    const rows = await this.db
      .select({
        id: meanings.id,
        definition: meanings.definition,
        isVerified: meanings.isVerified,
      })
      .from(meanings)
      .where(and(eq(meanings.wordId, wordId), isNull(meanings.deletedAt)));
    const wanted = definition.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id');
    const hit = rows.find(
      (r) => r.definition.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id') === wanted,
    );
    return hit ? { id: hit.id, isVerified: hit.isVerified } : null;
  }

  async republishRejectedWord(wordId: string): Promise<void> {
    await this.db
      .update(words)
      .set({ status: 'published', updatedAt: new Date() })
      .where(and(eq(words.id, wordId), eq(words.status, 'rejected')));
  }

  async insertAskAnswer(input: {
    jinyeId: string;
    commentId: string;
    userId: string;
    wordId: string;
    meaningId: string;
  }): Promise<void> {
    await this.db.insert(jinyeAskAnswers).values(input);
  }

  async setAskWordId(jinyeId: string, wordId: string): Promise<void> {
    await this.db
      .update(jinye)
      .set({ askWordId: wordId, updatedAt: new Date() })
      .where(eq(jinye.id, jinyeId));
  }

  async rejectUnverifiedMeaning(meaningId: string): Promise<void> {
    const rows = await this.db
      .select({ isVerified: meanings.isVerified, status: meanings.status })
      .from(meanings)
      .where(and(eq(meanings.id, meaningId), isNull(meanings.deletedAt)))
      .limit(1);
    const row = rows[0];
    if (!row || row.isVerified || row.status === 'rejected') return;
    await this.db
      .update(meanings)
      .set({ status: 'rejected', updatedAt: new Date() })
      .where(eq(meanings.id, meaningId));
    await this.db
      .update(contributions)
      .set({ status: 'rejected' })
      .where(
        and(
          eq(contributions.entityType, 'meaning'),
          eq(contributions.entityId, meaningId),
        ),
      );
  }

  async removeFreshComment(commentId: string): Promise<void> {
    const rows = await this.db
      .delete(jinyeComments)
      .where(eq(jinyeComments.id, commentId))
      .returning({ jinyeId: jinyeComments.jinyeId });
    const jinyeId = rows[0]?.jinyeId;
    if (jinyeId) await this.incrementPublishedCommentCount(jinyeId, -1);
  }

  async retireAskMeaningForComment(commentId: string): Promise<void> {
    const rows = await this.db
      .select({ meaningId: jinyeAskAnswers.meaningId })
      .from(jinyeAskAnswers)
      .where(eq(jinyeAskAnswers.commentId, commentId))
      .limit(1);
    const meaningId = rows[0]?.meaningId;
    if (meaningId) await this.rejectUnverifiedMeaning(meaningId);
  }

  async meaningHasVotes(meaningId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: votes.id })
      .from(votes)
      .where(and(eq(votes.entityType, 'meaning'), eq(votes.entityId, meaningId)))
      .limit(1);
    return rows.length > 0;
  }

  async listAskAnswers(jinyeId: string) {
    return this.db
      .select({
        commentId: jinyeAskAnswers.commentId,
        userId: jinyeAskAnswers.userId,
        username: users.username,
        displayName: users.displayName,
        body: jinyeComments.body,
        wordId: jinyeAskAnswers.wordId,
        meaningId: meanings.id,
        isVerified: meanings.isVerified,
        status: meanings.status,
      })
      .from(jinyeAskAnswers)
      .innerJoin(jinyeComments, eq(jinyeComments.id, jinyeAskAnswers.commentId))
      .innerJoin(users, eq(users.id, jinyeAskAnswers.userId))
      .innerJoin(meanings, eq(meanings.id, jinyeAskAnswers.meaningId))
      .where(
        and(
          eq(jinyeAskAnswers.jinyeId, jinyeId),
          eq(jinyeComments.status, 'published'),
          isNull(meanings.deletedAt),
        ),
      );
  }

  async findAskMeaningForComment(commentId: string): Promise<{
    jinyeId: string;
    meaningId: string;
    wordId: string;
    isVerified: boolean;
    status: string;
  } | null> {
    const rows = await this.db
      .select({
        jinyeId: jinyeAskAnswers.jinyeId,
        meaningId: jinyeAskAnswers.meaningId,
        wordId: jinyeAskAnswers.wordId,
        isVerified: meanings.isVerified,
        status: meanings.status,
      })
      .from(jinyeAskAnswers)
      .innerJoin(meanings, eq(meanings.id, jinyeAskAnswers.meaningId))
      .where(and(eq(jinyeAskAnswers.commentId, commentId), isNull(meanings.deletedAt)))
      .limit(1);
    return rows[0] ?? null;
  }

  async syncAskMeaningText(meaningId: string, text: string): Promise<void> {
    await this.db
      .update(meanings)
      .set({ definition: text, updatedAt: new Date() })
      .where(eq(meanings.id, meaningId));
    await this.db
      .update(meaningTranslations)
      .set({ translationText: text, updatedAt: new Date() })
      .where(
        and(eq(meaningTranslations.meaningId, meaningId), isNull(meaningTranslations.deletedAt)),
      );
  }
}

function mapLemmaLink(row: {
  link: typeof jinyeLemmaLinks.$inferSelect;
  lemma: string | null;
  proposedLemma: string | null;
}): JinyeLemmaLink {
  return {
    id: row.link.id,
    jinyeId: row.link.jinyeId ?? null,
    commentId: row.link.commentId ?? null,
    start: row.link.start,
    end: row.link.end,
    wordId: row.link.wordId,
    lemma: row.lemma ?? null,
    status: row.link.status as JinyeLemmaLinkStatus,
    source: row.link.source as JinyeLemmaLinkSource,
    proposedWordId: row.link.proposedWordId ?? null,
    proposedLemma: row.proposedLemma ?? null,
    proposedBy: row.link.proposedBy ?? null,
    reviewedBy: row.link.reviewedBy ?? null,
    reviewedAt: row.link.reviewedAt ?? null,
    createdAt: row.link.createdAt,
    updatedAt: row.link.updatedAt ?? null,
  };
}

function mapCommentJoined(row: {
  comment: JinyeCommentRow;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  authorDeletedAt: Date | null;
  userRole: string | null;
  sponsorTier?: string | null;
  displayedRoleBadge?: string | null;
  isEdited?: boolean;
}): JinyeComment {
  const deleted = row.authorDeletedAt != null;
  return {
    id: row.comment.id,
    jinyeId: row.comment.jinyeId,
    parentId: row.comment.parentId ?? null,
    userId: row.comment.userId,
    username: publicAccountName(row.username, deleted ? new Date() : null),
    displayName: publicAccountDisplayName(
      row.displayName,
      row.username,
      deleted ? new Date() : null,
    ),
    avatarUrl: deleted ? null : (row.avatarUrl ?? null),
    userRole: deleted ? null : (row.userRole ?? null),
    sponsorTier: deleted ? null : (row.sponsorTier ?? null),
    displayedRoleBadge: deleted ? null : (row.displayedRoleBadge ?? null),
    body: row.comment.body ?? '',
    bodyOriginal: row.comment.bodyOriginal ?? null,
    stickerId: row.comment.stickerId ?? null,
    audio: toEntityCommentAudio(row.comment),
    images: toJinyeImages(row.comment.images),
    status: row.comment.status as JinyeCommentStatus,
    createdAt: row.comment.createdAt,
    updatedAt: row.comment.updatedAt ?? null,
    isEdited: !!row.isEdited,
  };
}
