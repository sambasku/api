import { and, asc, desc, eq, gte, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { bekesah, userBlocks, userFollows, users } from '@/shared/database/drizzle/schema';
import type { BekesahCard, BekesahCursor, BekesahRecord, BekesahStatus } from '../domain/entities/bekesah.entity';
import type {
  BekesahRepository,
  CreateBekesahInput,
} from '../domain/repositories/bekesah.repository';

const cardColumns = {
  id: bekesah.id,
  userId: bekesah.userId,
  username: users.username,
  displayName: users.displayName,
  avatarUrl: users.avatarUrl,
  bodyMarkdown: bekesah.bodyMarkdown,
  status: bekesah.status,
  lat: bekesah.lat,
  lng: bekesah.lng,
  locationLabel: bekesah.locationLabel,
  repostOfId: bekesah.repostOfId,
  commentCount: bekesah.commentCount,
  repostCount: bekesah.repostCount,
  reactionCount: bekesah.reactionCount,
  createdAt: bekesah.createdAt,
  updatedAt: bekesah.updatedAt,
};

type CardRow = {
  id: string;
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bodyMarkdown: string;
  status: BekesahStatus;
  lat: number | null;
  lng: number | null;
  locationLabel: string | null;
  repostOfId: string | null;
  commentCount: number;
  repostCount: number;
  reactionCount: number;
  createdAt: Date;
  updatedAt: Date | null;
};

function toCard(row: CardRow): BekesahCard {
  return {
    id: row.id,
    userId: row.userId,
    username: row.username,
    displayName: row.displayName?.trim() || row.username,
    avatarUrl: row.avatarUrl,
    bodyMarkdown: row.bodyMarkdown,
    status: row.status,
    lat: row.lat,
    lng: row.lng,
    locationLabel: row.locationLabel,
    repostOfId: row.repostOfId,
    commentCount: row.commentCount,
    repostCount: row.repostCount,
    reactionCount: row.reactionCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function cursorCond(cursor?: BekesahCursor): SQL | undefined {
  if (!cursor) return undefined;
  const at = new Date(cursor.createdAtMs);
  return or(
    lt(bekesah.createdAt, at),
    and(eq(bekesah.createdAt, at), lt(bekesah.id, cursor.id)),
  );
}

/** Either-way: viewer memblokir author atau sebaliknya. */
function notBlockedEitherWay(viewerId: string, authorCol: AnySQLiteColumn): SQL {
  return sql`not exists (
    select 1 from ${userBlocks}
    where (${userBlocks.blockerId} = ${viewerId} and ${userBlocks.blockedId} = ${authorCol})
       or (${userBlocks.blockerId} = ${authorCol} and ${userBlocks.blockedId} = ${viewerId})
  )`;
}

function pageOf(rows: CardRow[], limit: number): { items: BekesahCard[]; hasMore: boolean } {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return { items: page.map(toCard), hasMore };
}

export class BekesahRepositoryImpl implements BekesahRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(input: CreateBekesahInput): Promise<BekesahCard> {
    const now = new Date();
    const [inserted] = await this.db
      .insert(bekesah)
      .values({
        userId: input.userId,
        bodyMarkdown: input.bodyMarkdown,
        bodyOriginal: input.bodyOriginal,
        status: 'published',
        repostOfId: null,
        lat: input.lat,
        lng: input.lng,
        locationLabel: input.locationLabel,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: bekesah.id });
    if (!inserted) throw new Error('bekesah insert failed');
    const card = await this.findVisibleById(inserted.id, null);
    if (!card) throw new Error('bekesah insert failed');
    return card;
  }

  async findById(id: string): Promise<BekesahRecord | null> {
    const [row] = await this.db
      .select({
        id: bekesah.id,
        userId: bekesah.userId,
        bodyMarkdown: bekesah.bodyMarkdown,
        status: bekesah.status,
        repostOfId: bekesah.repostOfId,
        lat: bekesah.lat,
        lng: bekesah.lng,
        locationLabel: bekesah.locationLabel,
        commentCount: bekesah.commentCount,
        repostCount: bekesah.repostCount,
        reactionCount: bekesah.reactionCount,
        createdAt: bekesah.createdAt,
        updatedAt: bekesah.updatedAt,
      })
      .from(bekesah)
      .where(eq(bekesah.id, id))
      .limit(1);
    return row ?? null;
  }

  async findVisibleById(id: string, viewerId: string | null): Promise<BekesahCard | null> {
    const block =
      viewerId && viewerId.length > 0
        ? notBlockedEitherWay(viewerId, bekesah.userId)
        : undefined;
    const [row] = await this.db
      .select(cardColumns)
      .from(bekesah)
      .innerJoin(users, eq(users.id, bekesah.userId))
      .where(
        and(
          eq(bekesah.id, id),
          eq(bekesah.status, 'published'),
          eq(users.isActive, true),
          isNull(users.deletedAt),
          block,
        ),
      )
      .limit(1);
    return row ? toCard(row) : null;
  }

  async listFollowing(
    viewerId: string,
    limit: number,
    cursor?: BekesahCursor,
  ): Promise<{ items: BekesahCard[]; hasMore: boolean }> {
    const rows = await this.db
      .select(cardColumns)
      .from(bekesah)
      .innerJoin(
        userFollows,
        and(
          eq(userFollows.followerId, viewerId),
          eq(userFollows.followeeId, bekesah.userId),
        ),
      )
      .innerJoin(users, eq(users.id, bekesah.userId))
      .where(
        and(
          eq(bekesah.status, 'published'),
          eq(users.isActive, true),
          isNull(users.deletedAt),
          notBlockedEitherWay(viewerId, bekesah.userId),
          cursorCond(cursor),
        ),
      )
      .orderBy(desc(bekesah.createdAt), desc(bekesah.id))
      .limit(limit + 1);
    return pageOf(rows, limit);
  }

  async listPublishedByUser(
    userId: string,
    viewerId: string | null,
    limit: number,
    cursor?: BekesahCursor,
  ): Promise<{ items: BekesahCard[]; hasMore: boolean }> {
    const block =
      viewerId && viewerId.length > 0 && viewerId !== userId
        ? notBlockedEitherWay(viewerId, bekesah.userId)
        : undefined;
    const rows = await this.db
      .select(cardColumns)
      .from(bekesah)
      .innerJoin(users, eq(users.id, bekesah.userId))
      .where(
        and(
          eq(bekesah.userId, userId),
          eq(bekesah.status, 'published'),
          eq(users.isActive, true),
          isNull(users.deletedAt),
          block,
          cursorCond(cursor),
        ),
      )
      .orderBy(desc(bekesah.createdAt), desc(bekesah.id))
      .limit(limit + 1);
    return pageOf(rows, limit);
  }

  async countOriginalsSince(userId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(bekesah)
      .where(
        and(
          eq(bekesah.userId, userId),
          isNull(bekesah.repostOfId),
          gte(bekesah.createdAt, since),
        ),
      );
    const n = Number(row?.n ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  async oldestOriginalSince(userId: string, since: Date): Promise<Date | null> {
    const [row] = await this.db
      .select({ createdAt: bekesah.createdAt })
      .from(bekesah)
      .where(
        and(
          eq(bekesah.userId, userId),
          isNull(bekesah.repostOfId),
          gte(bekesah.createdAt, since),
        ),
      )
      .orderBy(asc(bekesah.createdAt))
      .limit(1);
    return row?.createdAt ?? null;
  }

  async createRepost(input: { userId: string; repostOfId: string }): Promise<BekesahCard> {
    const now = new Date();
    const [inserted] = await this.db
      .insert(bekesah)
      .values({
        userId: input.userId,
        bodyMarkdown: '',
        bodyOriginal: null,
        status: 'published',
        repostOfId: input.repostOfId,
        lat: null,
        lng: null,
        locationLabel: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: bekesah.id });
    if (!inserted) throw new Error('bekesah repost insert failed');
    const card = await this.findVisibleById(inserted.id, null);
    if (!card) throw new Error('bekesah repost insert failed');
    return card;
  }

  async findPlainRepostByUser(
    originalId: string,
    userId: string,
  ): Promise<BekesahRecord | null> {
    const [row] = await this.db
      .select({
        id: bekesah.id,
        userId: bekesah.userId,
        bodyMarkdown: bekesah.bodyMarkdown,
        status: bekesah.status,
        repostOfId: bekesah.repostOfId,
        lat: bekesah.lat,
        lng: bekesah.lng,
        locationLabel: bekesah.locationLabel,
        commentCount: bekesah.commentCount,
        repostCount: bekesah.repostCount,
        reactionCount: bekesah.reactionCount,
        createdAt: bekesah.createdAt,
        updatedAt: bekesah.updatedAt,
      })
      .from(bekesah)
      .where(
        and(
          eq(bekesah.repostOfId, originalId),
          eq(bekesah.userId, userId),
          eq(bekesah.status, 'published'),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async adjustCount(
    id: string,
    field: 'comment' | 'repost' | 'reaction',
    delta: number,
  ): Promise<void> {
    const updatedAt = new Date();
    if (field === 'comment') {
      await this.db
        .update(bekesah)
        .set({
          commentCount: sql`max(0, ${bekesah.commentCount} + ${delta})`,
          updatedAt,
        })
        .where(eq(bekesah.id, id));
      return;
    }
    if (field === 'repost') {
      await this.db
        .update(bekesah)
        .set({
          repostCount: sql`max(0, ${bekesah.repostCount} + ${delta})`,
          updatedAt,
        })
        .where(eq(bekesah.id, id));
      return;
    }
    await this.db
      .update(bekesah)
      .set({
        reactionCount: sql`max(0, ${bekesah.reactionCount} + ${delta})`,
        updatedAt,
      })
      .where(eq(bekesah.id, id));
  }

  async markDeletedByAuthor(id: string, userId: string): Promise<boolean> {
    const updated = await this.db
      .update(bekesah)
      .set({ status: 'deleted_by_author', updatedAt: new Date() })
      .where(
        and(
          eq(bekesah.id, id),
          eq(bekesah.userId, userId),
          ne(bekesah.status, 'deleted_by_author'),
        ),
      )
      .returning({ id: bekesah.id });
    return updated.length > 0;
  }
}
