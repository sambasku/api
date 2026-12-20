import { NotFoundError } from '@/shared/errors/app-error';
import type { BekesahCommentCard } from '../../domain/entities/bekesah.entity';
import type { BekesahCommentRepository } from '../../domain/repositories/bekesah-comment.repository';
import type { BekesahRepository } from '../../domain/repositories/bekesah.repository';
import { decodeBekesahCursor, encodeBekesahCursor } from '../utils/bekesah-cursor';

export class ListBekesahCommentsUseCase {
  constructor(
    private readonly posts: Pick<BekesahRepository, 'findVisibleById'>,
    private readonly comments: BekesahCommentRepository,
  ) {}

  async execute(input: {
    bekesahId: string;
    viewerId: string | null;
    limit?: number;
    cursor?: string;
  }): Promise<{
    items: BekesahCommentCard[];
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const visible = await this.posts.findVisibleById(input.bekesahId, input.viewerId);
    if (!visible) {
      throw new NotFoundError('BEKESAH_NOT_FOUND', 'Bekesah tidak ditemukan');
    }
    const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
    const page = await this.comments.listPublished({
      bekesahId: input.bekesahId,
      viewerId: input.viewerId,
      limit,
      cursor: decodeBekesahCursor(input.cursor),
    });
    const last = page.items[page.items.length - 1];
    return {
      items: page.items,
      limit,
      hasMore: page.hasMore,
      nextCursor:
        page.hasMore && last ? encodeBekesahCursor(last.createdAt, last.id) : null,
    };
  }
}
