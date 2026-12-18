import type { Context } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { BekesahCard } from '../../domain/entities/bekesah.entity';
import type { CreateBekesahUseCase } from '../../application/use-cases/create-bekesah.use-case';
import type { DeleteBekesahUseCase } from '../../application/use-cases/delete-bekesah.use-case';
import type { GetBekesahDetailUseCase } from '../../application/use-cases/get-bekesah-detail.use-case';
import type { ListFollowingBekesahUseCase } from '../../application/use-cases/list-following-bekesah.use-case';
import type { ListUserBekesahUseCase } from '../../application/use-cases/list-user-bekesah.use-case';
import type { BekesahListQuery, CreateBekesahBody } from './validators/bekesah.validator';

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
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt ? row.updatedAt.toISOString() : null,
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

  private viewerId(c: Context<{ Variables: AppVariables }>): string | null {
    return c.get('user')?.user_id ?? null;
  }

  private requireUser(c: Context<{ Variables: AppVariables }>): AuthUser {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError();
    return user;
  }
}
