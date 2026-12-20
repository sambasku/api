import { and, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { userFollows, users } from '@/shared/database/drizzle/schema';
import type {
  FollowCursor,
  FollowListItem,
  FollowRelation,
  UserFollow,
} from '../domain/entities/user-follow.entity';
import type { UserFollowRepository } from '../domain/repositories/user-follow.repository';

type UserIdColumn = typeof userFollows.followerId | typeof userFollows.followeeId;

function mapFollow(row: {
  followerId: string;
  followeeId: string;
  notifyBekesah: boolean;
  createdAt: Date;
}): UserFollow {
  return {
    followerId: row.followerId,
    followeeId: row.followeeId,
    notifyBekesah: row.notifyBekesah,
    createdAt: row.createdAt,
  };
}

export class UserFollowRepositoryImpl implements UserFollowRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(
    followerId: string,
    followeeId: string,
  ): Promise<{ follow: UserFollow; created: boolean }> {
    const createdAt = new Date();
    const inserted = await this.db
      .insert(userFollows)
      .values({ followerId, followeeId, notifyBekesah: false, createdAt })
      .onConflictDoNothing()
      .returning();
    const row = inserted[0];
    if (row) return { follow: mapFollow(row), created: true };

    const [existing] = await this.db
      .select()
      .from(userFollows)
      .where(
        and(eq(userFollows.followerId, followerId), eq(userFollows.followeeId, followeeId)),
      )
      .limit(1);
    if (!existing) throw new Error('user follow insert failed');
    return { follow: mapFollow(existing), created: false };
  }

  async delete(followerId: string, followeeId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(userFollows)
      .where(
        and(eq(userFollows.followerId, followerId), eq(userFollows.followeeId, followeeId)),
      )
      .returning({ followerId: userFollows.followerId });
    return deleted.length > 0;
  }

  async updateNotify(
    followerId: string,
    followeeId: string,
    notifyBekesah: boolean,
  ): Promise<UserFollow | null> {
    const updated = await this.db
      .update(userFollows)
      .set({ notifyBekesah })
      .where(
        and(eq(userFollows.followerId, followerId), eq(userFollows.followeeId, followeeId)),
      )
      .returning();
    const row = updated[0];
    return row ? mapFollow(row) : null;
  }

  async deleteBetween(a: string, b: string): Promise<void> {
    if (!a || !b || a === b) return;
    await this.db
      .delete(userFollows)
      .where(
        or(
          and(eq(userFollows.followerId, a), eq(userFollows.followeeId, b)),
          and(eq(userFollows.followerId, b), eq(userFollows.followeeId, a)),
        ),
      );
  }

  listFollowing(userId: string, limit: number, cursor?: FollowCursor) {
    return this.listPeers({
      ownerColumn: userFollows.followerId,
      peerColumn: userFollows.followeeId,
      userId,
      limit,
      cursor,
    });
  }

  listFollowers(userId: string, limit: number, cursor?: FollowCursor) {
    return this.listPeers({
      ownerColumn: userFollows.followeeId,
      peerColumn: userFollows.followerId,
      userId,
      limit,
      cursor,
    });
  }

  async relationForViewer(viewerId: string | null, userId: string): Promise<FollowRelation> {
    const viewerKey = viewerId && viewerId.length > 0 ? viewerId : '';
    const rows = await this.db.all<{
      followers_count: number | bigint | null;
      following_count: number | bigint | null;
      notify_bekesah: number | boolean | null;
    }>(sql`
      select
        (select count(*) from ${userFollows} where ${userFollows.followeeId} = ${userId}) as followers_count,
        (select count(*) from ${userFollows} where ${userFollows.followerId} = ${userId}) as following_count,
        (
          select ${userFollows.notifyBekesah}
          from ${userFollows}
          where ${userFollows.followerId} = ${viewerKey}
            and ${userFollows.followeeId} = ${userId}
        ) as notify_bekesah
    `);
    const row = rows[0];
    const rawNotify = row?.notify_bekesah;
    const isFollowing = rawNotify !== null && rawNotify !== undefined;
    return {
      isFollowing,
      followersCount: asCount(row?.followers_count),
      followingCount: asCount(row?.following_count),
      notifyBekesah: isFollowing ? rawNotify === true || rawNotify === 1 : null,
    };
  }

  private async listPeers(input: {
    ownerColumn: UserIdColumn;
    peerColumn: UserIdColumn;
    userId: string;
    limit: number;
    cursor?: FollowCursor;
  }): Promise<{ items: FollowListItem[]; hasMore: boolean }> {
    const cursorAt = input.cursor ? new Date(input.cursor.createdAtMs) : null;
    const cursorSql =
      input.cursor && cursorAt
        ? or(
            lt(userFollows.createdAt, cursorAt),
            and(
              eq(userFollows.createdAt, cursorAt),
              lt(input.peerColumn, input.cursor.userId),
            ),
          )
        : undefined;
    const rows = await this.db
      .select({
        userId: input.peerColumn,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        createdAt: userFollows.createdAt,
      })
      .from(userFollows)
      .innerJoin(users, eq(users.id, input.peerColumn))
      .where(
        and(
          eq(input.ownerColumn, input.userId),
          eq(users.isActive, true),
          isNull(users.deletedAt),
          cursorSql,
        ),
      )
      .orderBy(desc(userFollows.createdAt), desc(input.peerColumn))
      .limit(input.limit + 1);

    const hasMore = rows.length > input.limit;
    const page = hasMore ? rows.slice(0, input.limit) : rows;
    return {
      hasMore,
      items: page.map((row) => ({
        userId: row.userId,
        username: row.username,
        displayName: row.displayName?.trim() || row.username,
        avatarUrl: row.avatarUrl,
        createdAt: row.createdAt,
      })),
    };
  }

  async listBekesahNotifyFollowerIds(followeeId: string, limit: number): Promise<string[]> {
    if (!followeeId || limit <= 0) return [];
    const rows = await this.db
      .select({ followerId: userFollows.followerId })
      .from(userFollows)
      .where(
        and(eq(userFollows.followeeId, followeeId), eq(userFollows.notifyBekesah, true)),
      )
      .orderBy(desc(userFollows.createdAt), desc(userFollows.followerId))
      .limit(limit);
    return rows.map((row) => row.followerId);
  }
}

function asCount(value: number | bigint | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}
