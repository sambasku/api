import type { Context } from 'hono';
import type { HubSearchUseCase } from '../../application/hub-search.use-case';
import type { HubSearchQueryBody } from './validators/hub-search.validator';

export class HubSearchController {
  constructor(private readonly deps: { search: HubSearchUseCase }) {}

  async search(c: Context, query: HubSearchQueryBody) {
    const user = c.get('user');
    const result = await this.deps.search.execute({
      q: query.q ?? '',
      kinds: query.kinds,
      limit: query.limit,
      viewerId: user?.user_id ?? null,
      viewerRoles: user?.roles,
    });

    return c.json({
      success: true as const,
      data: {
        q: result.q,
        kinds: result.kinds,
        items: result.items.map((item) => {
          if (item.kind === 'hashtag') {
            return { kind: 'hashtag' as const, id: item.id, tag: item.tag };
          }
          if (item.kind === 'user') {
            return {
              kind: 'user' as const,
              id: item.id,
              username: item.username,
              display_name: item.displayName,
              avatar_url: item.avatarUrl,
            };
          }
          if (item.kind === 'word') {
            return { kind: 'word' as const, id: item.id, lemma: item.lemma };
          }
          if (item.kind === 'explore') {
            return {
              kind: 'explore' as const,
              source_kind: item.sourceKind,
              id: item.id,
              preview: item.preview,
              slug: item.slug,
              created_at: item.createdAt.toISOString(),
            };
          }
          return {
            kind: 'content' as const,
            source_kind: item.sourceKind,
            id: item.id,
            preview: item.preview,
            created_at: item.createdAt.toISOString(),
          };
        }),
      },
    });
  }
}
