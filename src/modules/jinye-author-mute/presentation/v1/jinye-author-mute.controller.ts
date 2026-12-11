import type { Context } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { MuteJinyeAuthorUseCase } from '../../application/use-cases/mute-jinye-author.use-case';
import type { UnmuteJinyeAuthorUseCase } from '../../application/use-cases/unmute-jinye-author.use-case';
import type { ListMyJinyeMutesUseCase } from '../../application/use-cases/list-my-jinye-mutes.use-case';
import type {
  ListMyJinyeMutesQuery,
  MuteJinyeAuthorBody,
} from './validators/jinye-author-mute.validator';

export class JinyeAuthorMuteController {
  constructor(
    private readonly deps: {
      mute: MuteJinyeAuthorUseCase;
      unmute: UnmuteJinyeAuthorUseCase;
      list: ListMyJinyeMutesUseCase;
    },
  ) {}

  async list(
    c: Context<{ Variables: AppVariables }>,
    query: ListMyJinyeMutesQuery,
  ) {
    const user = this.requireUser(c);
    const page = await this.deps.list.execute(
      user.user_id,
      query.limit,
      query.cursor,
    );
    return c.json({
      success: true as const,
      data: page.items.map((row) => ({
        user_id: row.mutedId,
        username: row.mutedUsername ?? null,
        display_name: row.mutedDisplayName ?? null,
        avatar_url: row.mutedAvatarUrl ?? null,
        created_at: row.createdAt.toISOString(),
      })),
      meta: {
        limit: query.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async mute(
    c: Context<{ Variables: AppVariables }>,
    body: MuteJinyeAuthorBody,
  ) {
    const user = this.requireUser(c);
    const result = await this.deps.mute.execute(user.user_id, body.user_id);
    return c.json(
      {
        success: true as const,
        data: {
          user_id: result.mute.mutedId,
          created_at: result.mute.createdAt.toISOString(),
        },
      },
      result.created ? 201 : 200,
    );
  }

  async unmute(c: Context<{ Variables: AppVariables }>, mutedId: string) {
    const user = this.requireUser(c);
    await this.deps.unmute.execute(user.user_id, mutedId);
    return c.json({ success: true as const, data: { user_id: mutedId } });
  }

  private requireUser(c: Context): AuthUser {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    }
    return user;
  }
}
