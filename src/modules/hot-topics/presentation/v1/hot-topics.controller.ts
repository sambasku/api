import type { Context } from 'hono';
import type { ListHotTopicsUseCase } from '../../application/list-hot-topics.use-case';
import type { HotTopicsQueryBody } from './validators/hot-topics.validator';

export class HotTopicsController {
  constructor(private readonly deps: { list: ListHotTopicsUseCase }) {}

  async list(c: Context, query: HotTopicsQueryBody) {
    const result = await this.deps.list.execute({
      limit: query.limit,
      windowDays: query.window_days,
    });
    return c.json({
      success: true as const,
      data: {
        searched: {
          items: result.searched.items.map((i) => ({
            kind: i.kind,
            id: i.id,
            term: i.term,
            direction: i.direction,
            hit_count: i.hitCount,
            last_searched_at: i.lastSearchedAt.toISOString(),
            in_window: i.inWindow,
          })),
          meta: {
            in_window: result.searched.meta.inWindow,
            backfilled: result.searched.meta.backfilled,
            backfill_used: result.searched.meta.backfillUsed,
            window_days: result.searched.meta.windowDays,
          },
        },
        proposed: {
          items: result.proposed.items.map((i) => ({
            kind: i.kind,
            id: i.id,
            word_id: i.wordId,
            lemma: i.lemma,
            created_at: i.createdAt.toISOString(),
            in_window: i.inWindow,
          })),
          meta: {
            in_window: result.proposed.meta.inWindow,
            backfilled: result.proposed.meta.backfilled,
            backfill_used: result.proposed.meta.backfillUsed,
            window_days: result.proposed.meta.windowDays,
          },
        },
        viewed: {
          items: result.viewed.items.map((i) => ({
            kind: i.kind,
            word_id: i.wordId,
            lemma: i.lemma,
            view_count: i.viewCount,
            last_viewed_day: i.lastViewedDay,
            in_window: i.inWindow,
          })),
          meta: {
            in_window: result.viewed.meta.inWindow,
            backfilled: result.viewed.meta.backfilled,
            backfill_used: result.viewed.meta.backfillUsed,
            window_days: result.viewed.meta.windowDays,
          },
        },
        check: {
          items: result.check.items.map((i) => ({
            kind: i.kind,
            meaning_id: i.meaningId,
            word_id: i.wordId,
            lemma: i.lemma,
            definition_preview: i.definitionPreview,
            downvotes: i.downvotes,
            last_downvoted_at: i.lastDownvotedAt.toISOString(),
            in_window: i.inWindow,
          })),
          meta: {
            in_window: result.check.meta.inWindow,
            backfilled: result.check.meta.backfilled,
            backfill_used: result.check.meta.backfillUsed,
            window_days: result.check.meta.windowDays,
          },
        },
        verified: {
          items: result.verified.items.map((i) => ({
            kind: i.kind,
            word_id: i.wordId,
            lemma: i.lemma,
            verified_at: i.verifiedAt.toISOString(),
            in_window: i.inWindow,
          })),
          meta: {
            in_window: result.verified.meta.inWindow,
            backfilled: result.verified.meta.backfilled,
            backfill_used: result.verified.meta.backfillUsed,
            window_days: result.verified.meta.windowDays,
          },
        },
        commented: {
          items: result.commented.items.map((i) => ({
            kind: i.kind,
            word_id: i.wordId,
            lemma: i.lemma,
            comment_count: i.commentCount,
            last_commented_at: i.lastCommentedAt.toISOString(),
            in_window: i.inWindow,
          })),
          meta: {
            in_window: result.commented.meta.inWindow,
            backfilled: result.commented.meta.backfilled,
            backfill_used: result.commented.meta.backfillUsed,
            window_days: result.commented.meta.windowDays,
          },
        },
      },
    });
  }
}
