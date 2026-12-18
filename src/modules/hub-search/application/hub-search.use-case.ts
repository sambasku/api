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
    }
  | {
      kind: 'explore';
      sourceKind: string;
      id: string;
      preview: string;
      slug: string | null;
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

    // Parallel per kind (domain beda). Urutan items tetap = urutan `kinds`.
    // api#142 #4: dulu berurutan → latency = sum; high-read content di FTS.
    const buckets = await Promise.all(
      kinds.map((kind) => this.searchKind(kind, q, limit, query)),
    );

    return { q, kinds, items: buckets.flat() };
  }

  private async searchKind(
    kind: HubSearchKind,
    q: string,
    limit: number,
    query: HubSearchQuery,
  ): Promise<HubSearchItem[]> {
    if (kind === 'hashtag') {
      const prefix = normalizeHashtagPrefix(q);
      if (!prefix) return [];
      const hits = await this.repo.searchHashtags(prefix, limit);
      return hits.map((h) => ({ kind: 'hashtag' as const, id: h.id, tag: h.tag }));
    }

    if (kind === 'user') {
      const users = await this.suggestUsers.execute(q, query.viewerId);
      return users.slice(0, limit).map((u) => ({
        kind: 'user' as const,
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
      }));
    }

    if (kind === 'word') {
      const words = await this.searchWords.execute({
        q,
        limit,
        viewerId: query.viewerId ?? undefined,
        viewerRoles: query.viewerRoles,
        recordMiss: false,
      });
      return words.items.slice(0, limit).map((w) => ({
        kind: 'word' as const,
        id: w.id,
        lemma: w.lemma,
      }));
    }

    if (kind === 'explore') {
      const hits = await this.repo.searchExplore(q, limit);
      return hits.map((h) => ({
        kind: 'explore' as const,
        sourceKind: h.sourceKind,
        id: h.id,
        preview: h.preview,
        slug: h.slug,
        createdAt: h.createdAt,
      }));
    }

    const hits = await this.repo.searchContent(q, limit);
    return hits.map((h) => ({
      kind: 'content' as const,
      sourceKind: h.sourceKind,
      id: h.id,
      preview: h.preview,
      createdAt: h.createdAt,
    }));
  }
}
