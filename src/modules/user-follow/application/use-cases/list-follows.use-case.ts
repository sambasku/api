import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { BadRequestError } from '@/shared/errors/app-error';
import {
  decodeFollowCursor,
  encodeFollowCursor,
  type FollowCursor,
  type FollowListItem,
} from '../../domain/entities/user-follow.entity';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import { resolveFollowUser } from '../resolve-follow-user';

export type FollowListPage = {
  items: FollowListItem[];
  nextCursor: string | null;
  hasMore: boolean;
};

function clampLimit(limit: number): number {
  return Math.min(Math.max(limit, 1), 50);
}

async function pageFollows(
  users: UserRepository,
  load: UserFollowRepository['listFollowing'],
  username: string,
  limit: number,
  cursor?: string,
): Promise<FollowListPage> {
  const target = await resolveFollowUser(users, username);
  let decoded: FollowCursor | undefined;
  if (cursor) {
    const parsed = decodeFollowCursor(cursor);
    if (!parsed) {
      throw new BadRequestError('INVALID_CURSOR', 'Kursor tidak valid');
    }
    decoded = parsed;
  }
  const page = await load(target.id, clampLimit(limit), decoded);
  const last = page.items[page.items.length - 1];
  return {
    items: page.items,
    hasMore: page.hasMore,
    nextCursor:
      page.hasMore && last ? encodeFollowCursor(last.createdAt, last.userId) : null,
  };
}

export class ListFollowingUseCase {
  constructor(
    private readonly follows: UserFollowRepository,
    private readonly users: UserRepository,
  ) {}

  execute(username: string, limit = 20, cursor?: string) {
    return pageFollows(
      this.users,
      this.follows.listFollowing.bind(this.follows),
      username,
      limit,
      cursor,
    );
  }
}

export class ListFollowersUseCase {
  constructor(
    private readonly follows: UserFollowRepository,
    private readonly users: UserRepository,
  ) {}

  execute(username: string, limit = 20, cursor?: string) {
    return pageFollows(
      this.users,
      this.follows.listFollowers.bind(this.follows),
      username,
      limit,
      cursor,
    );
  }
}
