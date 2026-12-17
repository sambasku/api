import type { Context } from 'hono';
import {
  ListHashtagTimelineUseCase,
  normalizeTimelineTag,
} from '../../application/list-hashtag-timeline.use-case';
import type { HashtagTimelineQueryBody } from './validators/hashtag.validator';

export class HashtagController {
  constructor(private readonly deps: { listTimeline: ListHashtagTimelineUseCase }) {}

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
