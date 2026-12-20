import type { Context } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { FollowUserUseCase } from '../../application/use-cases/follow-user.use-case';
import type { UnfollowUserUseCase } from '../../application/use-cases/unfollow-user.use-case';
import type { UpdateFollowNotifyUseCase } from '../../application/use-cases/update-follow-notify.use-case';
import type {
  ListFollowersUseCase,
  ListFollowingUseCase,
} from '../../application/use-cases/list-follows.use-case';
import type { FollowListItem } from '../../domain/entities/user-follow.entity';
import type {
  FollowListQuery,
  UpdateFollowNotifyBody,
} from './validators/user-follow.validator';

function toListItem(row: FollowListItem) {
  return {
    user_id: row.userId,
    username: row.username,
    display_name: row.displayName,
    avatar_url: row.avatarUrl,
    created_at: row.createdAt.toISOString(),
  };
}

export class UserFollowController {
  constructor(
    private readonly deps: {
      follow: FollowUserUseCase;
      unfollow: UnfollowUserUseCase;
      updateNotify: UpdateFollowNotifyUseCase;
      listFollowing: ListFollowingUseCase;
      listFollowers: ListFollowersUseCase;
    },
  ) {}

  async follow(c: Context<{ Variables: AppVariables }>, username: string) {
    const user = this.requireUser(c);
    const result = await this.deps.follow.execute(user.user_id, username);
    return c.json(
      {
        success: true as const,
        data: {
          user_id: result.follow.followeeId,
          username: result.username,
          notify_bekesah: result.follow.notifyBekesah,
          created_at: result.follow.createdAt.toISOString(),
        },
      },
      result.created ? 201 : 200,
    );
  }

  async unfollow(c: Context<{ Variables: AppVariables }>, username: string) {
    const user = this.requireUser(c);
    const result = await this.deps.unfollow.execute(user.user_id, username);
    return c.json({ success: true as const, data: { username: result.username } });
  }

  async updateNotify(
    c: Context<{ Variables: AppVariables }>,
    username: string,
    body: UpdateFollowNotifyBody,
  ) {
    const user = this.requireUser(c);
    const result = await this.deps.updateNotify.execute(
      user.user_id,
      username,
      body.notify_bekesah,
    );
    return c.json({
      success: true as const,
      data: {
        username: result.username,
        notify_bekesah: result.notifyBekesah,
      },
    });
  }

  async following(
    c: Context<{ Variables: AppVariables }>,
    username: string,
    query: FollowListQuery,
  ) {
    const page = await this.deps.listFollowing.execute(username, query.limit, query.cursor);
    return c.json({
      success: true as const,
      data: page.items.map(toListItem),
      meta: {
        limit: query.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async followers(
    c: Context<{ Variables: AppVariables }>,
    username: string,
    query: FollowListQuery,
  ) {
    const page = await this.deps.listFollowers.execute(username, query.limit, query.cursor);
    return c.json({
      success: true as const,
      data: page.items.map(toListItem),
      meta: {
        limit: query.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  private requireUser(c: Context): AuthUser {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    return user;
  }
}
