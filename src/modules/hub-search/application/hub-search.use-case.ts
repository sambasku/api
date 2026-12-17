import type { SearchWordsUseCase } from '@/modules/word/application/use-cases/search-words.use-case';
import type { SuggestMentionUsersUseCase } from '@/modules/user/application/use-cases/suggest-mention-users.use-case';
import type { HubSearchRepository } from '../domain/hub-search.repository';
import {
  normalizeHashtagPrefix,
  normalizeHubQuery,
  parseHubKinds,
  type HubSearchKind,
} from '../domain/normalize-hub-query';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;

export type HubSearchItem =
  | { kind: 'hashtag'; id: string; tag: string }
  | {
      kind: 'user';
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
    }
  | { kind: 'word'; id: string; lemma: string }
  | {
      kind: 'content';
      sourceKind: string;
      id: string;
      preview: string;
      createdAt: Date;
    };

export interface HubSearchQuery {
  q: string;
  kinds?: string | null;
  limit?: number;
  viewerId?: string | null;
  viewerRoles?: string[];
}

export interface HubSearchResult {
  q: string;
  kinds: HubSearchKind[];
  items: HubSearchItem[];
}

export class HubSearchUseCase {
  constructor(
    private readonly repo: HubSearchRepository,
    private readonly suggestUsers: SuggestMentionUsersUseCase,
    private readonly searchWords: SearchWordsUseCase,
  ) {}

  async execute(query: HubSearchQuery): Promise<HubSearchResult> {
    const q = normalizeHubQuery(query.q);
    const kinds = parseHubKinds(query.kinds);
    const limit = Math.min(MAX_LIMIT, Math.max(1, query.limit ?? DEFAULT_LIMIT));

    if (!q) {
      return { q, kinds, items: [] };
    }

    const items: HubSearchItem[] = [];

    for (const kind of kinds) {
      if (kind === 'hashtag') {
        const prefix = normalizeHashtagPrefix(q);
        if (prefix) {
          const hits = await this.repo.searchHashtags(prefix, limit);
          for (const h of hits) {
            items.push({ kind: 'hashtag', id: h.id, tag: h.tag });
          }
        }
        continue;
      }

      if (kind === 'user') {
        const users = await this.suggestUsers.execute(q, query.viewerId);
        for (const u of users.slice(0, limit)) {
          items.push({
            kind: 'user',
            id: u.id,
            username: u.username,
            displayName: u.displayName,
            avatarUrl: u.avatarUrl,
          });
        }
        continue;
      }

      if (kind === 'word') {
        const words = await this.searchWords.execute({
          q,
          limit,
          viewerId: query.viewerId ?? undefined,
          viewerRoles: query.viewerRoles,
          recordMiss: false,
        });
        for (const w of words.items.slice(0, limit)) {
          items.push({ kind: 'word', id: w.id, lemma: w.lemma });
        }
        continue;
      }

      if (kind === 'content') {
        const hits = await this.repo.searchContent(q, limit);
        for (const h of hits) {
          items.push({
            kind: 'content',
            sourceKind: h.sourceKind,
            id: h.id,
            preview: h.preview,
            createdAt: h.createdAt,
          });
        }
      }
    }

    return { q, kinds, items };
  }
}
