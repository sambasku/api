import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  COMMENT_REACTION_KINDS,
  commentReactions,
  type CommentReactionKind,
  type CommentReactionTargetType,
} from '@/shared/database/drizzle/schema/comment-reactions.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import {
  publicAccountDisplayName,
  publicAccountName,
} from '@/shared/constants/deleted-account';
import { authorNotBlockedByViewer } from '@/shared/database/drizzle/user-block-filter';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  CommentReactionRepository,
  CommentReactionSummary,
  CommentReactionTarget,
  CommentReactor,
} from '../domain/repositories/comment-reaction.repository';
import { commentReactionTargetKey } from '../domain/repositories/comment-reaction.repository';

function emptySummary(): CommentReactionSummary {
  return { countsByKind: {}, total: 0, myKind: null };
}

function encodeReactionCursor(at: Date, id: string): string {
  return Buffer.from(`${at.getTime()}:${id}`, 'utf8').toString('base64url');
}

function decodeReactionCursor(
  cursor: string | undefined,
): { at: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const sep = raw.lastIndexOf(':');
    if (sep <= 0) return null;
    const ms = Number(raw.slice(0, sep));
    const id = raw.slice(sep + 1);
    if (!Number.isFinite(ms) || id.length === 0) return null;
    return { at: new Date(ms), id };
  } catch {
    return null;
  }
}

export class CommentReactionRepositoryImpl implements CommentReactionRepository {
  constructor(private readonly db: AppDatabase) {}

  async getSummary(input: {
    target: CommentReactionTarget;
    viewerUserId?: string | null;
  }): Promise<CommentReactionSummary> {
    const map = await this.getSummariesMany({
      targets: [input.target],
      viewerUserId: input.viewerUserId,
    });
    return map.get(commentReactionTargetKey(input.target)) ?? emptySummary();
  }

  async getSummariesMany(input: {
    targets: CommentReactionTarget[];
    viewerUserId?: string | null;
  }): Promise<Map<string, CommentReactionSummary>> {
    const out = new Map<string, CommentReactionSummary>();
    if (input.targets.length === 0) return out;

    const deduped = [
      ...new Map(
        input.targets.map((t) => [commentReactionTargetKey(t), t]),
      ).values(),
    ];
    for (const t of deduped) {
      out.set(commentReactionTargetKey(t), emptySummary());
    }

    const ids = deduped.map((t) => t.targetId);
    const rows = await this.db
      .select({
        targetType: commentReactions.targetType,
        targetId: commentReactions.targetId,
        kind: commentReactions.kind,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(commentReactions)
      .where(inArray(commentReactions.targetId, ids))
      .groupBy(
        commentReactions.targetType,
        commentReactions.targetId,
        commentReactions.kind,
      );

    const wanted = new Set(deduped.map(commentReactionTargetKey));
    for (const row of rows) {
      const key = `${row.targetType}:${row.targetId}`;
      if (!wanted.has(key)) continue;
      const kind = row.kind as CommentReactionKind;
      if (!COMMENT_REACTION_KINDS.includes(kind)) continue;
      const summary = out.get(key) ?? emptySummary();
      summary.countsByKind[kind] = row.count;
      summary.total += row.count;
      out.set(key, summary);
    }

    if (input.viewerUserId) {
      const mine = await this.db
        .select({
          targetType: commentReactions.targetType,
          targetId: commentReactions.targetId,
          kind: commentReactions.kind,
        })
        .from(commentReactions)
        .where(
          and(
            eq(commentReactions.userId, input.viewerUserId),
            inArray(commentReactions.targetId, ids),
          ),
        );
      for (const row of mine) {
        const key = `${row.targetType}:${row.targetId}`;
        if (!wanted.has(key)) continue;
        const summary = out.get(key) ?? emptySummary();
        summary.myKind = row.kind as CommentReactionKind;
        out.set(key, summary);
      }
    }

    return out;
  }

  async upsert(input: {
    target: CommentReactionTarget;
    userId: string;
    kind: CommentReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: CommentReactionKind | null;
  }> {
    const existing = await this.db
      .select({ kind: commentReactions.kind })
      .from(commentReactions)
      .where(
        and(
          eq(commentReactions.targetType, input.target.targetType),
          eq(commentReactions.targetId, input.target.targetId),
          eq(commentReactions.userId, input.userId),
        ),
      )
      .limit(1);

    const previousKind =
      (existing[0]?.kind as CommentReactionKind | undefined) ?? null;

    if (previousKind === input.kind) {
      return { inserted: false, previousKind };
    }

    const now = new Date();
    if (previousKind == null) {
      await this.db.insert(commentReactions).values({
        targetType: input.target.targetType,
        targetId: input.target.targetId,
        userId: input.userId,
        kind: input.kind,
        createdAt: now,
        updatedAt: null,
      });
      return { inserted: true, previousKind: null };
    }

    await this.db
      .update(commentReactions)
      .set({ kind: input.kind, updatedAt: now })
      .where(
        and(
          eq(commentReactions.targetType, input.target.targetType),
          eq(commentReactions.targetId, input.target.targetId),
          eq(commentReactions.userId, input.userId),
        ),
      );
    return { inserted: false, previousKind };
  }

  async delete(input: {
    target: CommentReactionTarget;
    userId: string;
  }): Promise<boolean> {
    const deleted = await this.db
      .delete(commentReactions)
      .where(
        and(
          eq(commentReactions.targetType, input.target.targetType),
          eq(commentReactions.targetId, input.target.targetId),
          eq(commentReactions.userId, input.userId),
        ),
      )
      .returning({ id: commentReactions.id });
    return deleted.length > 0;
  }

  async listReactors(input: {
    target: CommentReactionTarget;
    kind?: CommentReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<CommentReactor>> {
    const limit = Math.min(Math.max(input.limit || 20, 1), 50);
    const cur = decodeReactionCursor(input.cursor);
    const conds = [
      eq(commentReactions.targetType, input.target.targetType),
      eq(commentReactions.targetId, input.target.targetId),
    ];
    if (input.kind) {
      conds.push(eq(commentReactions.kind, input.kind));
    }
    if (cur) {
      conds.push(
        sql`(${commentReactions.updatedAt} is not null and ${commentReactions.updatedAt} < ${cur.at}) or (${commentReactions.updatedAt} is null and ${commentReactions.createdAt} < ${cur.at}) or (coalesce(${commentReactions.updatedAt}, ${commentReactions.createdAt}) = ${cur.at} and ${commentReactions.id} < ${cur.id})`,
      );
    }
    const hideFilter = authorNotBlockedByViewer(
      input.viewerUserId,
      commentReactions.userId,
    );
    if (hideFilter) conds.push(hideFilter);

    const rows = await this.db
      .select({
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        deletedAt: users.deletedAt,
        kind: commentReactions.kind,
        createdAt: commentReactions.createdAt,
        updatedAt: commentReactions.updatedAt,
        id: commentReactions.id,
      })
      .from(commentReactions)
      .innerJoin(users, eq(users.id, commentReactions.userId))
      .where(and(...conds))
      .orderBy(
        desc(
          sql`coalesce(${commentReactions.updatedAt}, ${commentReactions.createdAt})`,
        ),
        desc(commentReactions.id),
      )
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const items: CommentReactor[] = pageRows.map((row) => {
      const deleted = row.deletedAt != null;
      const reactedAt = row.updatedAt ?? row.createdAt;
      return {
        userId: row.userId,
        username: publicAccountName(row.username, deleted ? new Date() : null),
        displayName: publicAccountDisplayName(
          row.displayName,
          row.username,
          deleted ? new Date() : null,
        ),
        avatarUrl: deleted ? null : (row.avatarUrl ?? null),
        kind: row.kind as CommentReactionKind,
        reactedAt,
      };
    });
    const last = pageRows[pageRows.length - 1];
    const lastAt = last ? (last.updatedAt ?? last.createdAt) : null;
    return {
      items,
      nextCursor:
        hasMore && last && lastAt
          ? encodeReactionCursor(lastAt, last.id)
          : null,
      hasMore,
    };
  }
}

// Re-export type for callers that import target type from impl path by mistake.
export type { CommentReactionTargetType };
