import { and, desc, eq, inArray, lt, or } from 'drizzle-orm';
import type { AppDatabase } from '@/shared/database/drizzle/client';
import { userBlocks, users } from '@/shared/database/drizzle/schema';
import type { UserBlock } from '../domain/entities/user-block.entity';
import type { UserBlockRepository } from '../domain/repositories/user-block.repository';

export class UserBlockRepositoryImpl implements UserBlockRepository {
  constructor(private readonly db: AppDatabase) {}

  async create(blockerId: string, blockedId: string): Promise<UserBlock> {
    const createdAt = new Date();
    await this.db
      .insert(userBlocks)
      .values({ blockerId, blockedId, createdAt })
      .onConflictDoNothing();
    const [row] = await this.db
      .select()
      .from(userBlocks)
      .where(
        and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)),
      )
      .limit(1);
    if (!row) throw new Error('user block insert failed');
    return {
      blockerId: row.blockerId,
      blockedId: row.blockedId,
      createdAt: row.createdAt,
    };
  }

  async delete(blockerId: string, blockedId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(userBlocks)
      .where(
        and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)),
      )
      .returning({ blockerId: userBlocks.blockerId });
    return deleted.length > 0;
  }

  async isBlocked(blockerId: string, blockedId: string): Promise<boolean> {
    if (!blockerId || !blockedId || blockerId === blockedId) return false;
    const [row] = await this.db
      .select({ blockerId: userBlocks.blockerId })
      .from(userBlocks)
      .where(
        and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)),
      )
      .limit(1);
    return !!row;
  }

  async isBlockedEitherWay(a: string, b: string): Promise<boolean> {
    if (!a || !b || a === b) return false;
    const [row] = await this.db
      .select({ blockerId: userBlocks.blockerId })
      .from(userBlocks)
      .where(
        or(
          and(eq(userBlocks.blockerId, a), eq(userBlocks.blockedId, b)),
          and(eq(userBlocks.blockerId, b), eq(userBlocks.blockedId, a)),
        ),
      )
      .limit(1);
    return !!row;
  }

  async blockedEitherWayPeerIds(userId: string, peerIds: string[]): Promise<string[]> {
    const ids = [...new Set(peerIds)].filter((id) => id && id !== userId);
    if (!userId || ids.length === 0) return [];
    const blocked = new Set<string>();
    const chunkSize = 80;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const rows = await this.db
        .select({
          blockerId: userBlocks.blockerId,
          blockedId: userBlocks.blockedId,
        })
        .from(userBlocks)
        .where(
          or(
            and(eq(userBlocks.blockerId, userId), inArray(userBlocks.blockedId, chunk)),
            and(eq(userBlocks.blockedId, userId), inArray(userBlocks.blockerId, chunk)),
          ),
        );
      for (const row of rows) {
        blocked.add(row.blockerId === userId ? row.blockedId : row.blockerId);
      }
    }
    return [...blocked];
  }

  async listByBlocker(
    blockerId: string,
    limit: number,
    cursor?: string,
  ): Promise<{ items: UserBlock[]; nextCursor: string | null; hasMore: boolean }> {
    const rows = await this.db
      .select({
        blockerId: userBlocks.blockerId,
        blockedId: userBlocks.blockedId,
        createdAt: userBlocks.createdAt,
        blockedUsername: users.username,
        blockedDisplayName: users.displayName,
        blockedAvatarUrl: users.avatarUrl,
      })
      .from(userBlocks)
      .innerJoin(users, eq(users.id, userBlocks.blockedId))
      .where(
        and(
          eq(userBlocks.blockerId, blockerId),
          cursor ? lt(userBlocks.blockedId, cursor) : undefined,
        ),
      )
      .orderBy(desc(userBlocks.blockedId))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items: UserBlock[] = page.map((r) => ({
      blockerId: r.blockerId,
      blockedId: r.blockedId,
      createdAt: r.createdAt,
      blockedUsername: r.blockedUsername,
      blockedDisplayName: r.blockedDisplayName?.trim() || r.blockedUsername,
      blockedAvatarUrl: r.blockedAvatarUrl,
    }));
    return {
      items,
      nextCursor: hasMore && items.length ? items[items.length - 1].blockedId : null,
      hasMore,
    };
  }
}
