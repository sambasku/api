import type { Context } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables } from '@/shared/types';
import type {
  DeleteCommentReactionUseCase,
  GetCommentReactionSummaryUseCase,
  ListCommentReactorsUseCase,
  PutCommentReactionUseCase,
} from '../../application/use-cases/comment-reaction.use-cases';
import type { CommentReactionSummary } from '../../domain/repositories/comment-reaction.repository';
import type { CommentReactionRepository } from '../../domain/repositories/comment-reaction.repository';
import { commentReactionTargetKey } from '../../domain/repositories/comment-reaction.repository';
import type {
  BatchCommentReactionQuery,
  CommentReactionParams,
  ListCommentReactorsQuery,
  PutCommentReactionBody,
} from './validators/comment-reaction.validator';

type Ctx = Context<{ Variables: AppVariables }>;

function toReactionSummaryWire(summary: CommentReactionSummary) {
  return {
    counts_by_kind: summary.countsByKind,
    total: summary.total,
    my_kind: summary.myKind,
  };
}

export class CommentReactionController {
  constructor(
    private readonly deps: {
      getSummary: GetCommentReactionSummaryUseCase;
      putReaction: PutCommentReactionUseCase;
      deleteReaction: DeleteCommentReactionUseCase;
      listReactors: ListCommentReactorsUseCase;
      reactions: CommentReactionRepository;
    },
  ) {}

  private viewerId(c: Ctx): string | null {
    return c.get('user')?.user_id ?? null;
  }

  private requireUserId(c: Ctx): string {
    const id = c.get('user')?.user_id;
    if (!id) throw new UnauthorizedError();
    return id;
  }

  private targetOf(params: CommentReactionParams) {
    return { targetType: params.targetType, targetId: params.id };
  }

  async getSummary(c: Ctx, params: CommentReactionParams) {
    const summary = await this.deps.getSummary.execute({
      target: this.targetOf(params),
      viewerUserId: this.viewerId(c),
    });
    return c.json({ success: true as const, data: toReactionSummaryWire(summary) });
  }

  async batchSummaries(c: Ctx, query: BatchCommentReactionQuery) {
    const map = await this.deps.reactions.getSummariesMany({
      targets: query.targets,
      viewerUserId: this.viewerId(c),
    });
    const data = query.targets.map((t) => {
      const summary =
        map.get(commentReactionTargetKey(t)) ??
        ({ countsByKind: {}, total: 0, myKind: null } satisfies CommentReactionSummary);
      return {
        target_type: t.targetType,
        target_id: t.targetId,
        ...toReactionSummaryWire(summary),
      };
    });
    return c.json({ success: true as const, data });
  }

  async putReaction(
    c: Ctx,
    params: CommentReactionParams,
    body: PutCommentReactionBody,
  ) {
    const summary = await this.deps.putReaction.execute({
      target: this.targetOf(params),
      userId: this.requireUserId(c),
      kind: body.kind,
    });
    return c.json({ success: true as const, data: toReactionSummaryWire(summary) });
  }

  async deleteReaction(c: Ctx, params: CommentReactionParams) {
    const summary = await this.deps.deleteReaction.execute({
      target: this.targetOf(params),
      userId: this.requireUserId(c),
    });
    return c.json({ success: true as const, data: toReactionSummaryWire(summary) });
  }

  async listReactors(
    c: Ctx,
    params: CommentReactionParams,
    query: ListCommentReactorsQuery,
  ) {
    const page = await this.deps.listReactors.execute({
      target: this.targetOf(params),
      viewerUserId: this.requireUserId(c),
      kind: query.kind,
      limit: query.limit,
      cursor: query.cursor,
    });
    return c.json({
      data: page.items.map((r) => ({
        user_id: r.userId,
        username: r.username,
        display_name: r.displayName,
        avatar_url: r.avatarUrl,
        kind: r.kind,
        reacted_at: r.reactedAt.toISOString(),
      })),
      meta: {
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }
}
