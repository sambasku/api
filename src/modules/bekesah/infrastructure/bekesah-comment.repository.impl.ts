import { and, desc, eq, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { bekesahComments, userBlocks, users } from '@/shared/database/drizzle/schema';
import type {
  BekesahComment,
  BekesahCommentCard,
  BekesahCursor,
} from '../domain/entities/bekesah.entity';
import type {
  BekesahCommentRepository,
  CreateBekesahCommentInput,
} from '../domain/repositories/bekesah-comment.repository';

function notBlockedEitherWay(viewerId: string, authorCol: AnySQLiteColumn): SQL {
  return sql`not exists (
    select 1 from ${userBlocks}
    where (${userBlocks.blockerId} = ${viewerId} and ${userBlocks.blockedId} = ${authorCol})
       or (${userBlocks.blockerId} = ${authorCol} and ${userBlocks.blockedId} = ${viewerId})
  )`;
}

function cursorCond(cursor?: BekesahCursor): SQL | undefined {
  if (!cursor) return undefined;
  const at = new Date(cursor.createdAtMs);
  return or(
    lt(bekesahComments.createdAt, at),
    and(eq(bekesahComments.createdAt, at), lt(bekesahComments.id, cursor.id)),
  );
}

export class BekesahCommentRepositoryImpl implements BekesahCommentRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(input: CreateBekesahCommentInput): Promise<BekesahCommentCard> {
    const now = new Date();
    const [inserted] = await this.db
      .insert(bekesahComments)
      .values({
        bekesahId: input.bekesahId,
        userId: input.userId,
        body: input.body,
        bodyOriginal: input.bodyOriginal,
        status: 'published',
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: bekesahComments.id });
    if (!inserted) throw new Error('bekesah comment insert failed');
    const card = await this.findCard(inserted.id);
    if (!card) throw new Error('bekesah comment insert failed');
    return card;
  }

  async findById(id: string): Promise<BekesahComment | null> {
    const [row] = await this.db
      .select({
        id: bekesahComments.id,
        bekesahId: bekesahComments.bekesahId,
        userId: bekesahComments.userId,
        body: bekesahComments.body,
        status: bekesahComments.status,
        createdAt: bekesahComments.createdAt,
        updatedAt: bekesahComments.updatedAt,
      })
      .from(bekesahComments)
      .where(eq(bekesahComments.id, id))
      .limit(1);
    return row ?? null;
  }

  async listPublished(input: {
    bekesahId: string;
    viewerId: string | null;
    limit: number;
    cursor?: BekesahCursor;
  }): Promise<{ items: BekesahCommentCard[]; hasMore: boolean }> {
    const block =
      input.viewerId && input.viewerId.length > 0
        ? notBlockedEitherWay(input.viewerId, bekesahComments.userId)
        : undefined;
    const rows = await this.db
      .select({
        id: bekesahComments.id,
        bekesahId: bekesahComments.bekesahId,
        userId: bekesahComments.userId,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        body: bekesahComments.body,
        createdAt: bekesahComments.createdAt,
        updatedAt: bekesahComments.updatedAt,
      })
      .from(bekesahComments)
      .innerJoin(users, eq(users.id, bekesahComments.userId))
      .where(
        and(
          eq(bekesahComments.bekesahId, input.bekesahId),
          eq(bekesahComments.status, 'published'),
          eq(users.isActive, true),
          isNull(users.deletedAt),
          block,
          cursorCond(input.cursor),
        ),
      )
      .orderBy(desc(bekesahComments.createdAt), desc(bekesahComments.id))
      .limit(input.limit + 1);
    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    return {
      hasMore,
      items: page.map((row) => ({
        id: row.id,
        bekesahId: row.bekesahId,
        userId: row.userId,
        username: row.username,
        displayName: row.displayName?.trim() || row.username,
        avatarUrl: row.avatarUrl,
        body: row.body,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
    };
  }

  async markDeletedByAuthor(id: string, userId: string): Promise<boolean> {
    const updated = await this.db
      .update(bekesahComments)
      .set({ status: 'deleted_by_author', updatedAt: new Date() })
      .where(
        and(
          eq(bekesahComments.id, id),
          eq(bekesahComments.userId, userId),
          ne(bekesahComments.status, 'deleted_by_author'),
        ),
      )
      .returning({ id: bekesahComments.id });
    return updated.length > 0;
  }

  private async findCard(id: string): Promise<BekesahCommentCard | null> {
    const [row] = await this.db
      .select({
        id: bekesahComments.id,
        bekesahId: bekesahComments.bekesahId,
        userId: bekesahComments.userId,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        body: bekesahComments.body,
        createdAt: bekesahComments.createdAt,
        updatedAt: bekesahComments.updatedAt,
      })
      .from(bekesahComments)
      .innerJoin(users, eq(users.id, bekesahComments.userId))
      .where(eq(bekesahComments.id, id))
      .limit(1);
    if (!row) return null;
    return {
      id: row.id,
      bekesahId: row.bekesahId,
      userId: row.userId,
      username: row.username,
      displayName: row.displayName?.trim() || row.username,
      avatarUrl: row.avatarUrl,
      body: row.body,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
