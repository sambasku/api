import { attachCommentRepliesTwoLevel } from '@/shared/comment/comment-threading';
import type { Comment } from '../../domain/entities/comment.entity';
import type { CommentRepository } from '../../domain/repositories/comment.repository';

export interface CommentWithVotes extends Comment {
  /** Legacy wire fields - selalu 0 setelah #457 (vote komentar diganti react). */
  upvotes: number;
  downvotes: number;
  replies?: CommentWithVotes[];
}

export interface ListWordCommentsResult {
  items: CommentWithVotes[];
  nextCursor: string | null;
  hasMore: boolean;
}

// List komentar PUBLISHED pada sebuah kata (09-api-comment.md) - publik,
// terbaru dulu untuk top-level, balasan 1 level kronologis naik.
// Batch replies (tanpa N+1). Vote counts dihentikan (#457 comment react).
export class ListWordCommentsUseCase {
  constructor(private readonly commentRepo: CommentRepository) {}

  async execute(
    wordId: string,
    params: { limit: number; cursor?: string; viewerId?: string | null },
  ): Promise<ListWordCommentsResult> {
    const page = await this.commentRepo.listByWord(wordId, params);
    const topIds = page.items.map((c) => c.id);
    const rawReplies =
      topIds.length > 0 && typeof this.commentRepo.listRepliesByParentIds === 'function'
        ? await this.commentRepo.listRepliesByParentIds(topIds, params.viewerId)
        : [];

    const withVotes = (c: Comment): CommentWithVotes => ({
      ...c,
      upvotes: 0,
      downvotes: 0,
    });

    const nested = attachCommentRepliesTwoLevel(
      page.items.map(withVotes),
      rawReplies.map(withVotes),
    );

    return {
      items: nested,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  }
}
