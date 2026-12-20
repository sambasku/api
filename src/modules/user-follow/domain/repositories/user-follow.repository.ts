import type {
  FollowCursor,
  FollowListItem,
  FollowRelation,
  UserFollow,
} from '../entities/user-follow.entity';

export interface UserFollowRepository {
  create(
    followerId: string,
    followeeId: string,
  ): Promise<{ follow: UserFollow; created: boolean }>;
  delete(followerId: string, followeeId: string): Promise<boolean>;
  updateNotify(
    followerId: string,
    followeeId: string,
    notifyBekesah: boolean,
  ): Promise<UserFollow | null>;
  /** Hapus kedua arah antara dua user. */
  deleteBetween(a: string, b: string): Promise<void>;
  listFollowing(
    userId: string,
    limit: number,
    cursor?: FollowCursor,
  ): Promise<{ items: FollowListItem[]; hasMore: boolean }>;
  listFollowers(
    userId: string,
    limit: number,
    cursor?: FollowCursor,
  ): Promise<{ items: FollowListItem[]; hasMore: boolean }>;
  relationForViewer(viewerId: string | null, userId: string): Promise<FollowRelation>;
  /**
   * Pengikut followee yang `notify_bekesah = true`, terbaru dulu.
   * Satu query; `limit` membatasi fan-out dalam satu Worker invocation.
   */
  listBekesahNotifyFollowerIds(followeeId: string, limit: number): Promise<string[]>;
}
