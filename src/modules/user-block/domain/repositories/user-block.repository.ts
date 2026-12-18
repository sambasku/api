import type { UserBlock } from '../entities/user-block.entity';

export interface UserBlockRepository {
  create(blockerId: string, blockedId: string): Promise<UserBlock>;
  delete(blockerId: string, blockedId: string): Promise<boolean>;
  /** true bila blocker memblokir blocked (satu arah). */
  isBlocked(blockerId: string, blockedId: string): Promise<boolean>;
  /** true bila salah satu arah (untuk mention/suggest). */
  isBlockedEitherWay(a: string, b: string): Promise<boolean>;
  /**
   * Peer di `peerIds` yang blok either-way dengan `userId`. Satu query IN,
   * bukan N x isBlockedEitherWay.
   */
  blockedEitherWayPeerIds(userId: string, peerIds: string[]): Promise<string[]>;
  listByBlocker(
    blockerId: string,
    limit: number,
    cursor?: string,
  ): Promise<{ items: UserBlock[]; nextCursor: string | null; hasMore: boolean }>;
}
