import type { HashtagTrendingRepository } from '../domain/hashtag-trending.repository';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export interface ListHashtagTrendingResult {
  items: { tag: string; recentAuthors: number }[];
}

/**
 * Baca snapshot "Sedang dibicarakan" (#508). Snapshot kosong → items [].
 */
export class ListHashtagTrendingUseCase {
  constructor(private readonly repo: HashtagTrendingRepository) {}

  async execute(limitRaw?: number): Promise<ListHashtagTrendingResult> {
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, limitRaw ?? DEFAULT_LIMIT),
    );
    const items = await this.repo.listActive(limit);
    return { items };
  }
}
