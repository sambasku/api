import type { Context } from 'hono';
import {
  ListHashtagTimelineUseCase,
  normalizeTimelineTag,
} from '../../application/list-hashtag-timeline.use-case';
import type { ListHashtagTrendingUseCase } from '../../application/list-hashtag-trending.use-case';
import type {
  HashtagTimelineQueryBody,
  HashtagTrendingQueryBody,
} from './validators/hashtag.validator';

export class HashtagController {
  constructor(
    private readonly deps: {
      listTimeline: ListHashtagTimelineUseCase;
      listTrending: ListHashtagTrendingUseCase;
    },
  ) {}

  async listTrending(c: Context, query: HashtagTrendingQueryBody) {
    const result = await this.deps.listTrending.execute(query.limit);
    return c.json({
      success: true as const,
      data: {
        items: result.items.map((i) => ({
          tag: i.tag,
          recent_authors: i.recentAuthors,
        })),
      },
    });
  }

  async listTimeline(c: Context, tagRaw: string, query: HashtagTimelineQueryBody) {
    const viewerId = c.get('user')?.user_id ?? null;
    const result = await this.deps.listTimeline.execute({
      tag: tagRaw,
      viewerId,
      limit: query.limit,
      cursor: query.cursor,
    });
    const tag = normalizeTimelineTag(tagRaw) ?? tagRaw.trim().replace(/^#/, '').toLowerCase();
    return c.json({
      success: true as const,
      data: {
        tag,
        items: result.items.map((i) => ({
          kind: i.kind,
          id: i.id,
          created_at: i.createdAt.toISOString(),
          author: {
            id: i.author.id,
            username: i.author.username,
            display_name: i.author.displayName,
            avatar_url: i.author.avatarUrl,
          },
        })),
        next_cursor: result.nextCursor,
      },
    });
  }
}
