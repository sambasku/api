export interface UserFollow {
  followerId: string;
  followeeId: string;
  notifyBekesah: boolean;
  createdAt: Date;
}

/** Orang di daftar following / followers (JOIN users). */
export interface FollowListItem {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: Date;
}

export interface FollowRelation {
  isFollowing: boolean;
  followersCount: number;
  followingCount: number;
  /** null bila viewer tidak mengikuti. */
  notifyBekesah: boolean | null;
}

export interface FollowCursor {
  createdAtMs: number;
  userId: string;
}

export function encodeFollowCursor(createdAt: Date, userId: string): string {
  return `${createdAt.getTime().toString(36)}.${userId}`;
}

export function decodeFollowCursor(raw: string): FollowCursor | null {
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const createdAtMs = Number.parseInt(raw.slice(0, dot), 36);
  const userId = raw.slice(dot + 1);
  if (!Number.isSafeInteger(createdAtMs) || createdAtMs < 0) return null;
  if (!userId || userId.length > 64 || !/^[\w-]+$/.test(userId)) return null;
  return { createdAtMs, userId };
}
