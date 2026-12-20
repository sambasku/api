import type { Context } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { BekesahCard, BekesahCommentCard } from '../../domain/entities/bekesah.entity';
import type { BekesahReactionSummary } from '../../domain/repositories/bekesah-reaction.repository';
import type { CreateBekesahUseCase } from '../../application/use-cases/create-bekesah.use-case';
import type { CreateBekesahCommentUseCase } from '../../application/use-cases/create-bekesah-comment.use-case';
import type { DeleteBekesahUseCase } from '../../application/use-cases/delete-bekesah.use-case';
import type { DeleteBekesahCommentUseCase } from '../../application/use-cases/delete-bekesah-comment.use-case';
import type { GetBekesahDetailUseCase } from '../../application/use-cases/get-bekesah-detail.use-case';
import type {
  DeleteBekesahReactionUseCase,
  GetBekesahReactionSummaryUseCase,
  PutBekesahReactionUseCase,
} from '../../application/use-cases/bekesah-reaction.use-cases';
import type { ListBekesahCommentsUseCase } from '../../application/use-cases/list-bekesah-comments.use-case';
import type { ListFollowingBekesahUseCase } from '../../application/use-cases/list-following-bekesah.use-case';
import type { ListUserBekesahUseCase } from '../../application/use-cases/list-user-bekesah.use-case';
import type { RepostBekesahUseCase } from '../../application/use-cases/repost-bekesah.use-case';
import type { UnrepostBekesahUseCase } from '../../application/use-cases/unrepost-bekesah.use-case';
import type {
  BekesahListQuery,
  CreateBekesahBody,
  CreateBekesahCommentBody,
  PutBekesahReactionBody,
} from './validators/bekesah.validator';

function toWire(row: BekesahCard) {
  return {
    id: row.id,
    user_id: row.userId,
    username: row.username,
    display_name: row.displayName,
    avatar_url: row.avatarUrl,
    body_markdown: row.bodyMarkdown,
    lat: row.lat,
    lng: row.lng,
    location_label: row.locationLabel,
    comment_count: row.commentCount,
    repost_count: row.repostCount,
    reaction_count: row.reactionCount,
    repost_of_id: row.repostOfId,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

function toCommentWire(row: BekesahCommentCard) {
  return {
    id: row.id,
    bekesah_id: row.bekesahId,
    user_id: row.userId,
    username: row.username,
    display_name: row.displayName,
    avatar_url: row.avatarUrl,
    body: row.body,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

function toReactionWire(summary: BekesahReactionSummary) {
  return {
    counts_by_kind: summary.countsByKind,
    total: summary.total,
    my_kind: summary.myKind,
  };
}

export class BekesahController {
  constructor(
    private readonly deps: {
      create: CreateBekesahUseCase;
      listFollowing: ListFollowingBekesahUseCase;
      getDetail: GetBekesahDetailUseCase;
      deleteBekesah: DeleteBekesahUseCase;
      listByUser: ListUserBekesahUseCase;
      createComment: CreateBekesahCommentUseCase;
      listComments: ListBekesahCommentsUseCase;
      deleteComment: DeleteBekesahCommentUseCase;
      getReactions: GetBekesahReactionSummaryUseCase;
      putReaction: PutBekesahReactionUseCase;
      deleteReaction: DeleteBekesahReactionUseCase;
      repost: RepostBekesahUseCase;
      unrepost: UnrepostBekesahUseCase;
    },
  ) {}

  async create(c: Context<{ Variables: AppVariables }>, body: CreateBekesahBody) {
    const user = this.requireUser(c);
    const created = await this.deps.create.execute({
      userId: user.user_id,
      bodyMarkdown: body.body_markdown,
      lat: body.lat,
      lng: body.lng,
      locationLabel: body.location_label,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toWire(created) }, 201);
  }

  async listFollowing(c: Context<{ Variables: AppVariables }>, query: BekesahListQuery) {
    const user = this.requireUser(c);
    const page = await this.deps.listFollowing.execute({
      viewerId: user.user_id,
      limit: query.limit,
      cursor: query.cursor,
    });
    return c.json({
      success: true as const,
      data: page.items.map(toWire),
      meta: {
        limit: page.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async detail(c: Context<{ Variables: AppVariables }>, id: string) {
    const row = await this.deps.getDetail.execute(id, this.viewerId(c));
    return c.json({ success: true as const, data: toWire(row) });
  }

  async remove(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = this.requireUser(c);
    await this.deps.deleteBekesah.execute({
      id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({
      success: true as const,
      data: { id, status: 'deleted_by_author' as const },
    });
  }

  async listByUser(
    c: Context<{ Variables: AppVariables }>,
    username: string,
    query: BekesahListQuery,
  ) {
    const page = await this.deps.listByUser.execute({
      username,
      viewerId: this.viewerId(c),
      limit: query.limit,
      cursor: query.cursor,
    });
    return c.json({
      success: true as const,
      data: page.items.map(toWire),
      meta: {
        limit: page.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async createComment(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: CreateBekesahCommentBody,
  ) {
    const user = this.requireUser(c);
    const created = await this.deps.createComment.execute({
      bekesahId: id,
      userId: user.user_id,
      body: body.body,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toCommentWire(created) }, 201);
  }

  async listComments(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    query: BekesahListQuery,
  ) {
    const page = await this.deps.listComments.execute({
      bekesahId: id,
      viewerId: this.viewerId(c),
      limit: query.limit,
      cursor: query.cursor,
    });
    return c.json({
      success: true as const,
      data: page.items.map(toCommentWire),
      meta: {
        limit: page.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async deleteComment(c: Context<{ Variables: AppVariables }>, id: string, commentId: string) {
    const user = this.requireUser(c);
    await this.deps.deleteComment.execute({
      bekesahId: id,
      id: commentId,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({
      success: true as const,
      data: { id: commentId, status: 'deleted_by_author' as const },
    });
  }

  async reactions(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    commentId?: string,
  ) {
    const data = await this.deps.getReactions.execute({
      bekesahId: id,
      commentId: commentId ?? null,
      viewerUserId: this.viewerId(c),
    });
    return c.json({ success: true as const, data: toReactionWire(data) });
  }

  async putReaction(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: PutBekesahReactionBody,
    commentId?: string,
  ) {
    const user = this.requireUser(c);
    const data = await this.deps.putReaction.execute({
      bekesahId: id,
      commentId: commentId ?? null,
      userId: user.user_id,
      kind: body.kind,
    });
    return c.json({ success: true as const, data: toReactionWire(data) });
  }

  async removeReaction(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    commentId?: string,
  ) {
    const user = this.requireUser(c);
    const data = await this.deps.deleteReaction.execute({
      bekesahId: id,
      commentId: commentId ?? null,
      userId: user.user_id,
    });
    return c.json({ success: true as const, data: toReactionWire(data) });
  }

  async repost(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = this.requireUser(c);
    const created = await this.deps.repost.execute({
      bekesahId: id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toWire(created) }, 201);
  }

  async unrepost(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = this.requireUser(c);
    await this.deps.unrepost.execute({
      bekesahId: id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: { ok: true as const } });
  }

  private viewerId(c: Context<{ Variables: AppVariables }>): string | null {
    return c.get('user')?.user_id ?? null;
  }

  private requireUser(c: Context<{ Variables: AppVariables }>): AuthUser {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError();
    return user;
  }
}
