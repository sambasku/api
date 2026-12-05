import type { Context } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { BlockUserUseCase } from '../../application/use-cases/block-user.use-case';
import type { UnblockUserUseCase } from '../../application/use-cases/unblock-user.use-case';
import type { ListMyBlocksUseCase } from '../../application/use-cases/list-my-blocks.use-case';
import type {
  BlockUserBody,
  ListMyBlocksQuery,
} from './validators/user-block.validator';

export class UserBlockController {
  constructor(
    private readonly deps: {
      block: BlockUserUseCase;
      unblock: UnblockUserUseCase;
      list: ListMyBlocksUseCase;
    },
  ) {}

  async list(c: Context<{ Variables: AppVariables }>, query: ListMyBlocksQuery) {
    const user = this.requireUser(c);
    const page = await this.deps.list.execute(user.user_id, query.limit, query.cursor);
    return c.json({
      success: true as const,
      data: page.items.map((row) => ({
        user_id: row.blockedId,
        username: row.blockedUsername ?? null,
        display_name: row.blockedDisplayName ?? null,
        avatar_url: row.blockedAvatarUrl ?? null,
        created_at: row.createdAt.toISOString(),
      })),
      meta: {
        limit: query.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async block(c: Context<{ Variables: AppVariables }>, body: BlockUserBody) {
    const user = this.requireUser(c);
    const result = await this.deps.block.execute(user.user_id, body.user_id);
    return c.json(
      {
        success: true as const,
        data: {
          user_id: result.block.blockedId,
          created_at: result.block.createdAt.toISOString(),
        },
      },
      result.created ? 201 : 200,
    );
  }

  async unblock(c: Context<{ Variables: AppVariables }>, blockedId: string) {
    const user = this.requireUser(c);
    await this.deps.unblock.execute(user.user_id, blockedId);
    return c.json({ success: true as const, data: { user_id: blockedId } });
  }

  private requireUser(c: Context): AuthUser {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    return user;
  }
}
