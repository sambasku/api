import type { UserBlock } from '../entities/user-block.entity';

export interface UserBlockRepository {
  create(blockerId: string, blockedId: string): Promise<UserBlock>;
  delete(blockerId: string, blockedId: string): Promise<boolean>;
  /** true bila blocker memblokir blocked (satu arah). */
  isBlocked(blockerId: string, blockedId: string): Promise<boolean>;
  /** true bila salah satu arah (untuk mention/suggest). */
  isBlockedEitherWay(a: string, b: string): Promise<boolean>;
  listByBlocker(
    blockerId: string,
    limit: number,
    cursor?: string,
  ): Promise<{ items: UserBlock[]; nextCursor: string | null; hasMore: boolean }>;
}
