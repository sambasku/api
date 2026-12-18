import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import {
  CHAT_REACTION_KINDS,
  chatReactions,
  type ChatReactionKind,
} from '@/shared/database/drizzle/schema/chat-reactions.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import {
  publicAccountDisplayName,
  publicAccountName,
} from '@/shared/constants/deleted-account';
import { authorNotBlockedByViewer } from '@/shared/database/drizzle/user-block-filter';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  ChatReactionRepository,
  ChatReactionSummary,
  ChatReactor,
} from '../domain/repositories/chat-reaction.repository';

function emptySummary(): ChatReactionSummary {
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

export class ChatReactionRepositoryImpl implements ChatReactionRepository {
  constructor(private readonly db: AppDatabase) {}

  async getSummary(input: {
    messageId: string;
    viewerUserId?: string | null;
  }): Promise<ChatReactionSummary> {
    const map = await this.getSummariesMany({
      messageIds: [input.messageId],
      viewerUserId: input.viewerUserId,
    });
    return map.get(input.messageId) ?? emptySummary();
  }

  async getSummariesMany(input: {
    messageIds: string[];
    viewerUserId?: string | null;
  }): Promise<Map<string, ChatReactionSummary>> {
    const out = new Map<string, ChatReactionSummary>();
    if (input.messageIds.length === 0) return out;

    const ids = [...new Set(input.messageIds)];
    for (const id of ids) out.set(id, emptySummary());

    const rows = await this.db
      .select({
        messageId: chatReactions.messageId,
        kind: chatReactions.kind,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(chatReactions)
      .where(inArray(chatReactions.messageId, ids))
      .groupBy(chatReactions.messageId, chatReactions.kind);

    for (const row of rows) {
      const kind = row.kind as ChatReactionKind;
      if (!CHAT_REACTION_KINDS.includes(kind)) continue;
      const summary = out.get(row.messageId) ?? emptySummary();
      summary.countsByKind[kind] = row.count;
      summary.total += row.count;
      out.set(row.messageId, summary);
    }

    if (input.viewerUserId) {
      const mine = await this.db
        .select({
          messageId: chatReactions.messageId,
          kind: chatReactions.kind,
        })
        .from(chatReactions)
        .where(
          and(
            eq(chatReactions.userId, input.viewerUserId),
            inArray(chatReactions.messageId, ids),
          ),
        );
      for (const row of mine) {
        const summary = out.get(row.messageId) ?? emptySummary();
        summary.myKind = row.kind as ChatReactionKind;
        out.set(row.messageId, summary);
      }
    }

    return out;
  }

  async upsert(input: {
    messageId: string;
    userId: string;
    kind: ChatReactionKind;
  }): Promise<{
    inserted: boolean;
    previousKind: ChatReactionKind | null;
  }> {
    // Satu statement: INSERT atau UPDATE kind. Same-kind = setWhere gagal
    // (SQLite no-op, tanpa tulis B-tree), RETURNING kosong.
    const now = new Date();
    const rows = await this.db
      .insert(chatReactions)
      .values({
        messageId: input.messageId,
        userId: input.userId,
        kind: input.kind,
        createdAt: now,
        updatedAt: null,
      })
      .onConflictDoUpdate({
        target: [chatReactions.userId, chatReactions.messageId],
        set: { kind: input.kind, updatedAt: now },
        setWhere: sql`${chatReactions.kind} != ${input.kind}`,
      })
      .returning({
        kind: chatReactions.kind,
        updatedAt: chatReactions.updatedAt,
      });

    if (rows.length === 0) {
      return { inserted: false, previousKind: input.kind };
    }
    const inserted = rows[0].updatedAt == null;
    if (inserted) {
      return { inserted: true, previousKind: null };
    }
    // Kind berubah; nilai lama tidak di-RETURNING. Call-site hanya cek
    // previousKind != null && !== kind untuk `changed`.
    const other =
      CHAT_REACTION_KINDS.find((k) => k !== input.kind) ?? input.kind;
    return { inserted: false, previousKind: other };
  }

  async delete(input: {
    messageId: string;
    userId: string;
  }): Promise<boolean> {
    const deleted = await this.db
      .delete(chatReactions)
      .where(
        and(
          eq(chatReactions.messageId, input.messageId),
          eq(chatReactions.userId, input.userId),
        ),
      )
      .returning({ id: chatReactions.id });
    return deleted.length > 0;
  }

  async listReactors(input: {
    messageId: string;
    kind?: ChatReactionKind;
    limit: number;
    cursor?: string;
    viewerUserId?: string | null;
  }): Promise<CursorPage<ChatReactor>> {
    const limit = Math.min(Math.max(input.limit || 20, 1), 50);
    const cur = decodeReactionCursor(input.cursor);
    const conds = [eq(chatReactions.messageId, input.messageId)];
    if (input.kind) {
      conds.push(eq(chatReactions.kind, input.kind));
    }
    if (cur) {
      conds.push(
        sql`(${chatReactions.updatedAt} is not null and ${chatReactions.updatedAt} < ${cur.at}) or (${chatReactions.updatedAt} is null and ${chatReactions.createdAt} < ${cur.at}) or (coalesce(${chatReactions.updatedAt}, ${chatReactions.createdAt}) = ${cur.at} and ${chatReactions.id} < ${cur.id})`,
      );
    }
    const hideFilter = authorNotBlockedByViewer(
      input.viewerUserId,
      chatReactions.userId,
    );
    if (hideFilter) conds.push(hideFilter);

    const rows = await this.db
      .select({
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        deletedAt: users.deletedAt,
        kind: chatReactions.kind,
        createdAt: chatReactions.createdAt,
        updatedAt: chatReactions.updatedAt,
        id: chatReactions.id,
      })
      .from(chatReactions)
      .innerJoin(users, eq(users.id, chatReactions.userId))
      .where(and(...conds))
      .orderBy(
        desc(
          sql`coalesce(${chatReactions.updatedAt}, ${chatReactions.createdAt})`,
        ),
        desc(chatReactions.id),
      )
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const items: ChatReactor[] = pageRows.map((row) => {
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
        kind: row.kind as ChatReactionKind,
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
