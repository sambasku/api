import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { attachCommentRepliesTwoLevel } from '@/shared/comment/comment-threading';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { authorNotBlockedByViewer } from '@/shared/database/drizzle/user-block-filter';
import {
  welcomeCommentRevisions,
  welcomeComments,
} from '@/shared/database/drizzle/schema/welcome-comments.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import { highestUserRoleSql } from '@/shared/database/highest-user-role-sql';
import { activeSponsorTierSql } from '@/shared/database/active-sponsor-sql';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { WelcomeComment } from '../domain/entities/welcome-comment.entity';
import type {
  NewWelcomeCommentInput,
  WelcomeCommentListFilter,
  WelcomeCommentRepository,
} from '../domain/repositories/welcome-comment.repository';

const COMMENT_REVISION_CAP = 50;

type WelcomeCommentRow = typeof welcomeComments.$inferSelect;

function toWelcomeComment(
  row: WelcomeCommentRow,
  meta: {
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    userRole: string | null;
    sponsorTier: string | null;
    displayedRoleBadge: string | null;
    authorDeletedAt: Date | null;
    isEdited: boolean;
  },
): WelcomeComment {
  return {
    id: row.id,
    joinedUserId: row.joinedUserId,
    parentId: row.parentId ?? null,
    userId: row.userId,
    username: meta.authorDeletedAt ? null : meta.username,
    displayName: meta.authorDeletedAt ? null : meta.displayName,
    avatarUrl: meta.authorDeletedAt ? null : meta.avatarUrl,
    userRole: meta.authorDeletedAt ? null : meta.userRole,
    sponsorTier: meta.authorDeletedAt ? null : (meta.sponsorTier ?? null),
    displayedRoleBadge: meta.authorDeletedAt
      ? null
      : (meta.displayedRoleBadge ?? null),
    authorDeletedAt: meta.authorDeletedAt,
    body: row.body,
    stickerId: row.stickerId ?? null,
    status: row.status,
    isEdited: meta.isEdited,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

const commentSelect = {
  c: welcomeComments,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  authorDeletedAt: users.deletedAt,
  userRole: highestUserRoleSql,
  sponsorTier: activeSponsorTierSql(users.id),
  displayedRoleBadge: users.displayedRoleBadge,
  isEdited: sql<boolean>`EXISTS (
    SELECT 1 FROM ${welcomeCommentRevisions}
    WHERE ${welcomeCommentRevisions.commentId} = ${welcomeComments.id}
  )`,
};

export class WelcomeCommentRepositoryImpl implements WelcomeCommentRepository {
  constructor(private readonly db: AppDatabase) {}

  async joinedUserExists(userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    return Boolean(row);
  }

  async createComment(input: NewWelcomeCommentInput): Promise<WelcomeComment> {
    const [row] = await this.db
      .insert(welcomeComments)
      .values({
        joinedUserId: input.joinedUserId,
        parentId: input.parentId ?? null,
        userId: input.userId,
        body: input.body,
        bodyOriginal: input.bodyOriginal,
        stickerId: input.stickerId ?? null,
        createdAt: new Date(),
      })
      .returning();
    if (!row) throw new Error('gagal menyimpan sapaan');
    const comment = await this.findCommentById(row.id);
    if (!comment) throw new Error('sapaan tidak ditemukan setelah dibuat');
    return comment;
  }

  async findCommentById(id: string): Promise<WelcomeComment | null> {
    const [row] = await this.db
      .select(commentSelect)
      .from(welcomeComments)
      .leftJoin(users, eq(users.id, welcomeComments.userId))
      .where(eq(welcomeComments.id, id))
      .limit(1);
    if (!row) return null;
    return toWelcomeComment(row.c, {
      username: row.username,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      userRole: row.userRole,
      sponsorTier: row.sponsorTier ?? null,
      displayedRoleBadge: row.displayedRoleBadge ?? null,
      authorDeletedAt: row.authorDeletedAt,
      isEdited: Boolean(row.isEdited),
    });
  }

  async listComments(
    joinedUserId: string,
    filter: WelcomeCommentListFilter,
  ): Promise<CursorPage<WelcomeComment>> {
    const limit = filter.limit;
    const conditions = [
      eq(welcomeComments.joinedUserId, joinedUserId),
      isNull(welcomeComments.parentId),
    ];
    if (filter.status) conditions.push(eq(welcomeComments.status, filter.status));
    if (filter.cursor) conditions.push(lt(welcomeComments.id, filter.cursor));
    const blockFilter = authorNotBlockedByViewer(
      filter.viewerId,
      welcomeComments.userId,
    );
    if (blockFilter) conditions.push(blockFilter);

    const rows = await this.db
      .select(commentSelect)
      .from(welcomeComments)
      .leftJoin(users, eq(users.id, welcomeComments.userId))
      .where(and(...conditions))
      .orderBy(desc(welcomeComments.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const tops = page.map((row) =>
      toWelcomeComment(row.c, {
        username: row.username,
        displayName: row.displayName,
        avatarUrl: row.avatarUrl,
        userRole: row.userRole,
        sponsorTier: row.sponsorTier ?? null,
        displayedRoleBadge: row.displayedRoleBadge ?? null,
        authorDeletedAt: row.authorDeletedAt,
        isEdited: Boolean(row.isEdited),
      }),
    );
    const topIds = tops.map((t) => t.id);
    let replies: WelcomeComment[] = [];
    if (topIds.length > 0) {
      const replyConds = [inArray(welcomeComments.parentId, topIds)];
      if (filter.status) replyConds.push(eq(welcomeComments.status, filter.status));
      const replyBlock = authorNotBlockedByViewer(
        filter.viewerId,
        welcomeComments.userId,
      );
      if (replyBlock) replyConds.push(replyBlock);
      const replyRows = await this.db
        .select(commentSelect)
        .from(welcomeComments)
        .leftJoin(users, eq(users.id, welcomeComments.userId))
        .where(and(...replyConds))
        .orderBy(welcomeComments.createdAt, welcomeComments.id);
      replies = replyRows.map((row) =>
        toWelcomeComment(row.c, {
          username: row.username,
          displayName: row.displayName,
          avatarUrl: row.avatarUrl,
          userRole: row.userRole,
          sponsorTier: row.sponsorTier ?? null,
          displayedRoleBadge: row.displayedRoleBadge ?? null,
          authorDeletedAt: row.authorDeletedAt,
          isEdited: Boolean(row.isEdited),
        }),
      );
    }
    return {
      items: attachCommentRepliesTwoLevel(tops, replies),
      nextCursor: hasMore ? (page[page.length - 1]?.c.id ?? null) : null,
      hasMore,
    };
  }

  async updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
  }): Promise<WelcomeComment | null> {
    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ body: welcomeComments.body })
        .from(welcomeComments)
        .where(eq(welcomeComments.id, input.commentId))
        .limit(1);
      if (!current) return null;

      await tx.insert(welcomeCommentRevisions).values({
        commentId: input.commentId,
        editorId: input.editorId,
        body: current.body,
        createdAt: now,
      });
      const revisions = await tx
        .select({ id: welcomeCommentRevisions.id })
        .from(welcomeCommentRevisions)
        .where(eq(welcomeCommentRevisions.commentId, input.commentId))
        .orderBy(desc(welcomeCommentRevisions.createdAt));
      const excess = revisions.slice(COMMENT_REVISION_CAP);
      if (excess.length > 0) {
        await tx
          .delete(welcomeCommentRevisions)
          .where(inArray(welcomeCommentRevisions.id, excess.map((r) => r.id)));
      }

      const [row] = await tx
        .update(welcomeComments)
        .set({ body: input.body, updatedAt: now })
        .where(
          and(
            eq(welcomeComments.id, input.commentId),
            eq(welcomeComments.status, 'published'),
            eq(welcomeComments.userId, input.editorId),
          ),
        )
        .returning({ id: welcomeComments.id });
      return row?.id ?? null;
    });
    if (!updated) return null;
    return this.findCommentById(updated);
  }

  async markCommentDeletedByAuthor(
    id: string,
    actorId: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .update(welcomeComments)
      .set({ status: 'deleted_by_author', deletedAt: new Date() })
      .where(
        and(
          eq(welcomeComments.id, id),
          eq(welcomeComments.userId, actorId),
          eq(welcomeComments.status, 'published'),
        ),
      )
      .returning({ id: welcomeComments.id });
    return Boolean(row);
  }

  async takedownComment(id: string, actorId: string): Promise<boolean> {
    const [row] = await this.db
      .update(welcomeComments)
      .set({
        status: 'taken_down',
        reviewedBy: actorId,
        reviewedAt: new Date(),
      })
      .where(
        and(eq(welcomeComments.id, id), eq(welcomeComments.status, 'published')),
      )
      .returning({ id: welcomeComments.id });
    return Boolean(row);
  }

  async listCommentRevisions(
    commentId: string,
  ): Promise<Array<{ editorId: string; body: string; createdAt: Date }>> {
    return this.db
      .select({
        editorId: welcomeCommentRevisions.editorId,
        body: welcomeCommentRevisions.body,
        createdAt: welcomeCommentRevisions.createdAt,
      })
      .from(welcomeCommentRevisions)
      .where(eq(welcomeCommentRevisions.commentId, commentId))
      .orderBy(
        desc(welcomeCommentRevisions.createdAt),
        desc(welcomeCommentRevisions.id),
      );
  }

  async listDistinctCommenterUserIds(joinedUserId: string): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ userId: welcomeComments.userId })
      .from(welcomeComments)
      .where(
        and(
          eq(welcomeComments.joinedUserId, joinedUserId),
          eq(welcomeComments.status, 'published'),
        ),
      );
    return rows.map((r) => r.userId);
  }

  async countPublishedByJoinedUser(joinedUserId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(welcomeComments)
      .where(
        and(
          eq(welcomeComments.joinedUserId, joinedUserId),
          eq(welcomeComments.status, 'published'),
        ),
      );
    return Number(row?.n ?? 0);
  }
}
