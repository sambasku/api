import type { Context } from 'hono';
import type { z } from 'zod';
import { NotFoundError, UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import { entityCommentMediaWireFields } from '@/shared/comment/entity-comment-wire';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { WelcomeComment } from '../../domain/entities/welcome-comment.entity';
import type {
  CreateWelcomeCommentUseCase,
  DeleteWelcomeCommentUseCase,
  ListWelcomeCommentsUseCase,
  TakedownWelcomeCommentUseCase,
  UpdateWelcomeCommentUseCase,
} from '../../application/use-cases/welcome-comment.use-cases';
import type {
  createWelcomeCommentBodySchema,
  updateWelcomeCommentBodySchema,
  welcomeCommentsQuerySchema,
} from './validators/welcome-comment.validator';

function requireUser(c: Context<{ Variables: AppVariables }>): AuthUser {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError();
  return user;
}

type WelcomeCommentWire = Record<string, unknown> & {
  id: string;
  replies?: WelcomeCommentWire[];
};

function toCommentWire(c: WelcomeComment): WelcomeCommentWire {
  const deleted = c.authorDeletedAt !== null;
  return {
    id: c.id,
    joined_user_id: c.joinedUserId,
    parent_id: c.parentId ?? null,
    user: {
      user_id: c.userId,
      username: deleted ? null : c.username,
      display_name: deleted ? null : c.displayName,
      avatar_url: deleted ? null : c.avatarUrl,
      is_verifier: !deleted && isVerifierRole(c.userRole ?? ''),
      is_sponsor: !deleted && c.sponsorTier != null,
      sponsor_tier: deleted ? null : (c.sponsorTier ?? null),
      displayed_role_badge: deleted ? null : (c.displayedRoleBadge ?? null),
    },
    ...entityCommentMediaWireFields({
      status: c.status,
      body: c.body,
      stickerId: c.stickerId,
      audio: null,
      image: null,
    }),
    status: c.status,
    is_edited: c.isEdited,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt?.toISOString() ?? null,
    replies: c.replies?.map(toCommentWire),
  };
}

export interface WelcomeCommentControllerDeps {
  list: ListWelcomeCommentsUseCase;
  create: CreateWelcomeCommentUseCase;
  update: UpdateWelcomeCommentUseCase;
  delete: DeleteWelcomeCommentUseCase;
  takedown: TakedownWelcomeCommentUseCase;
  users: UserRepository;
}

export class WelcomeCommentController {
  constructor(private readonly deps: WelcomeCommentControllerDeps) {}

  private async resolveJoinedUserId(username: string): Promise<string> {
    const user = await this.deps.users.findByUsername(username);
    if (!user || user.deletedAt) {
      throw new NotFoundError(
        'USER_NOT_FOUND',
        'Pengguna tidak ditemukan atau sudah tidak aktif',
      );
    }
    return user.id;
  }

  async listComments(
    c: Context<{ Variables: AppVariables }>,
    username: string,
    query: z.infer<typeof welcomeCommentsQuerySchema>,
  ) {
    const joinedUserId = await this.resolveJoinedUserId(username);
    const viewerId = c.get('user')?.user_id ?? null;
    const page = await this.deps.list.execute(
      joinedUserId,
      query.cursor,
      query.limit,
      viewerId,
    );
    return c.json({
      success: true as const,
      data: {
        items: page.items.map(toCommentWire),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async createComment(
    c: Context<{ Variables: AppVariables }>,
    username: string,
    body: z.infer<typeof createWelcomeCommentBodySchema>,
  ) {
    const user = requireUser(c);
    const created = await this.deps.create.execute({
      joinedUsername: username,
      parentId: body.parent_id,
      userId: user.user_id,
      body: body.body,
      stickerId: body.sticker_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toCommentWire(created) }, 201);
  }

  async getCommentEditHistory(
    c: Context<{ Variables: AppVariables }>,
    commentId: string,
  ) {
    const data = await this.deps.list.getEditHistory(commentId);
    return c.json({ success: true as const, data });
  }

  async updateComment(
    c: Context<{ Variables: AppVariables }>,
    commentId: string,
    body: z.infer<typeof updateWelcomeCommentBodySchema>,
  ) {
    const user = requireUser(c);
    const updated = await this.deps.update.execute({
      commentId,
      userId: user.user_id,
      body: body.body,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toCommentWire(updated) });
  }

  async deleteComment(
    c: Context<{ Variables: AppVariables }>,
    commentId: string,
  ) {
    const user = requireUser(c);
    await this.deps.delete.execute(commentId, user.user_id);
    return c.json({ success: true as const, data: null });
  }

  async takedownComment(
    c: Context<{ Variables: AppVariables }>,
    commentId: string,
  ) {
    const user = requireUser(c);
    await this.deps.takedown.execute(commentId, user.user_id);
    return c.json({ success: true as const, data: null });
  }
}
