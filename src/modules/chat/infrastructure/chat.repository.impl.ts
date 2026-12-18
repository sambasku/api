import { and, asc, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { activeSponsorTierSql } from '@/shared/database/active-sponsor-sql';
import { highestUserRoleSql } from '@/shared/database/highest-user-role-sql';
import { ilikeCompat } from '@/shared/database/drizzle/ilike-compat';
import { authorNotBlockedByViewer } from '@/shared/database/drizzle/user-block-filter';
import {
  chatMessageDeletions,
  chatMessageModerationSnapshots,
  chatMessageRevisions,
  chatMessages,
} from '@/shared/database/drizzle/schema/chat.schema';
import { users } from '@/shared/database/drizzle/schema/users.schema';
import {
  chatBodySnippet,
  escapeChatLike,
} from '../application/utils/chat-search-helpers';
import {
  CHAT_PING_BODY,
  CHAT_TOMBSTONE_SNIPPET,
  type ChatMessage,
  type ChatMessageKind,
  type ChatMessageModerationSnapshot,
  type ChatMessageRevision,
} from '../domain/entities/chat-message.entity';
import type {
  ChatRepository,
  CreateChatMessageInput,
  EditChatMessageInput,
  ListAroundChatMessagesFilter,
  ListChatMessagesFilter,
  ListChatMessagesResult,
  ListChatModerationSnapshotsFilter,
  ListChatModerationSnapshotsResult,
  SearchChatMessagesFilter,
  SearchChatMessagesResult,
  TombstoneChatMessageInput,
} from '../domain/repositories/chat.repository';

type ChatRow = typeof chatMessages.$inferSelect;
type ModerationSnapshotRow = typeof chatMessageModerationSnapshots.$inferSelect;

type ChatAuthorExtras = {
  userRole: string | null;
  sponsorTier: string | null;
  displayedRoleBadge: string | null;
  authorDeletedAt: Date | null;
};

/** Alias users untuk username penghapus (join daftar salinan moderasi). */
const moderationDeleter = alias(users, 'moderation_deleter');

function toModerationSnapshot(
  row: ModerationSnapshotRow,
): ChatMessageModerationSnapshot {
  return {
    messageId: row.messageId,
    userId: row.userId,
    username: row.username ?? null,
    displayName: row.displayName ?? null,
    kind: (row.kind as ChatMessageKind) || 'text',
    body: row.body ?? null,
    stickerId: row.stickerId ?? null,
    replyToId: row.replyToId ?? null,
    replySnippet: row.replySnippet ?? null,
    revisions: (row.revisionsJson as ChatMessageModerationSnapshot['revisions']) ?? [],
    messageCreatedAt: row.messageCreatedAt,
    deletedAt: row.deletedAt,
    deletedBy: row.deletedBy,
    deletionReason: row.deletionReason ?? null,
    snapshotAt: row.snapshotAt,
  };
}

function toDomain(row: ChatRow, extras?: ChatAuthorExtras): ChatMessage {
  const hidden = extras?.authorDeletedAt != null;
  const sponsorTier = hidden ? null : (extras?.sponsorTier ?? null);
  return {
    id: row.id,
    channel: row.channel,
    userId: row.userId,
    username: row.username ?? null,
    displayName: row.displayName ?? null,
    avatarUrl: row.avatarUrl ?? null,
    isVerifier: hidden ? false : isVerifierRole(extras?.userRole ?? ''),
    isSponsor: sponsorTier != null,
    sponsorTier,
    displayedRoleBadge: hidden ? null : (extras?.displayedRoleBadge ?? null),
    kind: (row.kind as ChatMessageKind) || 'text',
    body: row.body ?? null,
    stickerId: row.stickerId ?? null,
    audioUrl: row.audioUrl ?? null,
    audioPath: row.audioPath ?? null,
    audioSha: row.audioSha ?? null,
    durationMs: row.durationMs ?? null,
    replyToId: row.replyToId ?? null,
    replySnippet: row.replySnippet ?? null,
    replyUsername: row.replyUsername ?? null,
    editedAt: row.editedAt ?? null,
    deletedAt: row.deletedAt ?? null,
    deletedBy: row.deletedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? null,
  };
}

function mapJoinedRow(r: {
  message: ChatRow;
  userRole: string | null;
  sponsorTier: string | null;
  displayedRoleBadge: string | null;
  authorDeletedAt: Date | null;
}): ChatMessage {
  return toDomain(r.message, {
    userRole: r.userRole,
    sponsorTier: r.sponsorTier,
    displayedRoleBadge: r.displayedRoleBadge,
    authorDeletedAt: r.authorDeletedAt,
  });
}

function toRevision(
  row: typeof chatMessageRevisions.$inferSelect,
): ChatMessageRevision {
  return {
    id: row.id,
    messageId: row.messageId,
    editorId: row.editorId,
    body: row.body,
    createdAt: row.createdAt,
  };
}

export class ChatRepositoryImpl implements ChatRepository {
  constructor(private readonly db: AppDatabase) {}

  /** Satu query: pesan + peran live (JOIN users, bukan N+1). */
  private selectWithAuthor() {
    return this.db
      .select({
        message: chatMessages,
        userRole: highestUserRoleSql,
        sponsorTier: activeSponsorTierSql(users.id),
        displayedRoleBadge: users.displayedRoleBadge,
        authorDeletedAt: users.deletedAt,
      })
      .from(chatMessages)
      .leftJoin(users, eq(users.id, chatMessages.userId));
  }

  async create(input: CreateChatMessageInput): Promise<ChatMessage> {
    const [row] = await this.db
      .insert(chatMessages)
      .values({
        ...(input.id ? { id: input.id } : {}),
        channel: input.channel,
        userId: input.userId,
        username: input.username,
        displayName: input.displayName,
        avatarUrl: input.avatarUrl,
        kind: input.kind,
        body: input.body,
        stickerId: input.stickerId,
        audioUrl: input.audioUrl ?? null,
        audioPath: input.audioPath ?? null,
        audioSha: input.audioSha ?? null,
        durationMs: input.durationMs ?? null,
        replyToId: input.replyToId,
        replySnippet: input.replySnippet,
        replyUsername: input.replyUsername,
      })
      .returning();
    // Enrich peran live sebelum mirror / wire (1 query JOIN).
    const enriched = await this.findById(row.id);
    return enriched ?? toDomain(row);
  }

  async findById(id: string): Promise<ChatMessage | null> {
    const [row] = await this.selectWithAuthor()
      .where(eq(chatMessages.id, id))
      .limit(1);
    return row ? mapJoinedRow(row) : null;
  }

  async list(filter: ListChatMessagesFilter): Promise<ListChatMessagesResult> {
    const limit = Math.min(Math.max(filter.limit || 50, 1), 100);
    const conds = [eq(chatMessages.channel, filter.channel)];
    const blockFilter = authorNotBlockedByViewer(filter.viewerId, chatMessages.userId);
    if (blockFilter) conds.push(blockFilter);

    const hasBefore = filter.beforeCreatedAt && filter.beforeId;
    const hasAfter = filter.afterCreatedAt && filter.afterId;

    if (hasBefore) {
      conds.push(
        sql`(${chatMessages.createdAt} < ${filter.beforeCreatedAt} or (${chatMessages.createdAt} = ${filter.beforeCreatedAt} and ${chatMessages.id} < ${filter.beforeId}))`,
      );
    } else if (hasAfter) {
      conds.push(
        sql`(${chatMessages.createdAt} > ${filter.afterCreatedAt} or (${chatMessages.createdAt} = ${filter.afterCreatedAt} and ${chatMessages.id} > ${filter.afterId}))`,
      );
    }

    // Default / before: ambil terbaru dulu lalu reverse ke ASC (baca chat).
    // after: ASC langsung (pesan lebih baru).
    const orderNewestFirst = !hasAfter;
    const rows = await this.selectWithAuthor()
      .where(and(...conds))
      .orderBy(
        orderNewestFirst
          ? desc(chatMessages.createdAt)
          : asc(chatMessages.createdAt),
        orderNewestFirst ? desc(chatMessages.id) : asc(chatMessages.id),
      )
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    const ordered = orderNewestFirst ? [...slice].reverse() : slice;
    const items = ordered.map(mapJoinedRow);
    return { items, hasMore };
  }

  async listAround(
    filter: ListAroundChatMessagesFilter,
  ): Promise<ListChatMessagesResult | null> {
    const limit = Math.min(Math.max(filter.limit || 50, 1), 100);
    const pivot = await this.findById(filter.aroundId);
    if (!pivot || pivot.channel !== filter.channel) return null;

    const olderLimit = Math.max(Math.floor((limit - 1) / 2), 0);
    const newerLimit = Math.max(limit - 1 - olderLimit, 0);

    const blockFilter = authorNotBlockedByViewer(
      filter.viewerId,
      chatMessages.userId,
    );
    let centerVisible = true;
    if (blockFilter) {
      const [row] = await this.selectWithAuthor()
        .where(and(eq(chatMessages.id, pivot.id), blockFilter))
        .limit(1);
      centerVisible = Boolean(row);
    }

    const [older, newer] = await Promise.all([
      olderLimit > 0
        ? this.list({
            channel: filter.channel,
            limit: olderLimit,
            beforeCreatedAt: pivot.createdAt,
            beforeId: pivot.id,
            viewerId: filter.viewerId,
          })
        : Promise.resolve({ items: [] as ChatMessage[], hasMore: false }),
      newerLimit > 0
        ? this.list({
            channel: filter.channel,
            limit: newerLimit,
            afterCreatedAt: pivot.createdAt,
            afterId: pivot.id,
            viewerId: filter.viewerId,
          })
        : Promise.resolve({ items: [] as ChatMessage[], hasMore: false }),
    ]);

    return {
      items: [
        ...older.items,
        ...(centerVisible ? [pivot] : []),
        ...newer.items,
      ],
      hasMore: older.hasMore,
      hasMoreNewer: newer.hasMore,
    };
  }

  async search(
    filter: SearchChatMessagesFilter,
  ): Promise<SearchChatMessagesResult> {
    const limit = Math.min(Math.max(filter.limit || 20, 1), 20);
    const q = filter.q.trim();
    const pat = `%${escapeChatLike(q)}%`;
    const conds = [
      eq(chatMessages.channel, filter.channel),
      eq(chatMessages.kind, 'text'),
      isNull(chatMessages.deletedAt),
      ilikeCompat(chatMessages.body, pat),
    ];
    const blockFilter = authorNotBlockedByViewer(
      filter.viewerId,
      chatMessages.userId,
    );
    if (blockFilter) conds.push(blockFilter);

    if (filter.beforeCreatedAt && filter.beforeId) {
      conds.push(
        sql`(${chatMessages.createdAt} < ${filter.beforeCreatedAt} or (${chatMessages.createdAt} = ${filter.beforeCreatedAt} and ${chatMessages.id} < ${filter.beforeId}))`,
      );
    }

    const rows = await this.selectWithAuthor()
      .where(and(...conds))
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    const items = slice.map((r) => {
      const m = mapJoinedRow(r);
      return {
        id: m.id,
        createdAt: m.createdAt,
        bodySnippet: chatBodySnippet(m.body ?? '', q),
        userId: m.userId,
        username: m.username,
        displayName: m.displayName,
        avatarUrl: m.avatarUrl,
      };
    });
    return { items, hasMore };
  }

  async editText(input: EditChatMessageInput): Promise<ChatMessage | null> {
    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      await tx.insert(chatMessageRevisions).values({
        messageId: input.id,
        editorId: input.editorId,
        body: input.previousBody,
      });
      const [row] = await tx
        .update(chatMessages)
        .set({
          body: input.body,
          editedAt: now,
          updatedAt: now,
        })
        .where(eq(chatMessages.id, input.id))
        .returning();
      return row ?? null;
    });
    if (!updated) return null;
    return (await this.findById(updated.id)) ?? toDomain(updated);
  }

  async tombstone(
    input: TombstoneChatMessageInput,
  ): Promise<ChatMessage | null> {
    const now = new Date();
    const reason = input.reason ?? 'author';
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, input.id));
      if (!current) return null;

      // Salinan moderasi (admin-only) sebelum body & revisi dihapus.
      const revisions = await tx
        .select()
        .from(chatMessageRevisions)
        .where(eq(chatMessageRevisions.messageId, input.id))
        .orderBy(asc(chatMessageRevisions.createdAt));
      await tx
        .insert(chatMessageModerationSnapshots)
        .values({
          messageId: current.id,
          userId: current.userId,
          username: current.username,
          displayName: current.displayName,
          kind: current.kind,
          body: current.body,
          stickerId: current.stickerId,
          replyToId: current.replyToId,
          replySnippet: current.replySnippet,
          revisionsJson: revisions.map((r) => ({
            body: r.body,
            editor_id: r.editorId,
            created_at: r.createdAt.toISOString(),
          })),
          messageCreatedAt: current.createdAt,
          deletedAt: now,
          deletedBy: input.deletedBy,
          deletionReason: reason,
          snapshotAt: now,
        })
        .onConflictDoNothing();

      // Riwayat suntingan tidak lagi bisa dibaca pengguna.
      await tx
        .delete(chatMessageRevisions)
        .where(eq(chatMessageRevisions.messageId, input.id));

      const [row] = await tx
        .update(chatMessages)
        .set({
          body: null,
          stickerId: null,
          audioUrl: null,
          audioPath: null,
          audioSha: null,
          durationMs: null,
          deletedAt: now,
          deletedBy: input.deletedBy,
          updatedAt: now,
        })
        .where(eq(chatMessages.id, input.id))
        .returning();
      if (!row) return null;

      // Kutipan di balasan orang lain tidak boleh menampilkan teks asli.
      // Skip baris yang sudah tombstone (hindari rewrite B-tree sia-sia).
      await tx
        .update(chatMessages)
        .set({ replySnippet: CHAT_TOMBSTONE_SNIPPET })
        .where(
          and(
            eq(chatMessages.replyToId, input.id),
            sql`(${chatMessages.replySnippet} is null or ${chatMessages.replySnippet} != ${CHAT_TOMBSTONE_SNIPPET})`,
          ),
        );

      await tx
        .insert(chatMessageDeletions)
        .values({
          messageId: input.id,
          deletedBy: input.deletedBy,
          reason,
        })
        .onConflictDoNothing();

      return row;
    });
    if (!updated) return null;
    return (await this.findById(updated.id)) ?? toDomain(updated);
  }

  async findModerationSnapshot(
    messageId: string,
  ): Promise<ChatMessageModerationSnapshot | null> {
    const [row] = await this.db
      .select()
      .from(chatMessageModerationSnapshots)
      .where(eq(chatMessageModerationSnapshots.messageId, messageId))
      .limit(1);
    if (!row) return null;
    return toModerationSnapshot(row);
  }

  async listModerationSnapshots(
    filter: ListChatModerationSnapshotsFilter,
  ): Promise<ListChatModerationSnapshotsResult> {
    const limit = Math.min(Math.max(filter.limit || 20, 1), 100);
    // Satu query: salinan + username penghapus (LEFT JOIN, tanpa N+1).
    const rows = await this.db
      .select({
        snapshot: chatMessageModerationSnapshots,
        deletedByUsername: moderationDeleter.username,
      })
      .from(chatMessageModerationSnapshots)
      .leftJoin(
        moderationDeleter,
        eq(moderationDeleter.id, chatMessageModerationSnapshots.deletedBy),
      )
      .where(
        filter.beforeId
          ? lt(chatMessageModerationSnapshots.id, filter.beforeId)
          : undefined,
      )
      .orderBy(desc(chatMessageModerationSnapshots.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = (hasMore ? rows.slice(0, limit) : rows).map((r) => ({
      ...toModerationSnapshot(r.snapshot),
      snapshotId: r.snapshot.id,
      deletedByUsername: r.deletedByUsername ?? null,
    }));
    return { items, hasMore };
  }

  async listRevisions(messageId: string): Promise<ChatMessageRevision[]> {
    const rows = await this.db
      .select()
      .from(chatMessageRevisions)
      .where(eq(chatMessageRevisions.messageId, messageId))
      .orderBy(desc(chatMessageRevisions.createdAt));
    return rows.map(toRevision);
  }

  async findLatestPing(channel: string): Promise<ChatMessage | null> {
    const [row] = await this.selectWithAuthor()
      .where(
        and(
          eq(chatMessages.channel, channel),
          eq(chatMessages.kind, 'system'),
          eq(chatMessages.body, CHAT_PING_BODY),
          sql`${chatMessages.deletedAt} is null`,
        ),
      )
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(1);
    return row ? mapJoinedRow(row) : null;
  }

}
