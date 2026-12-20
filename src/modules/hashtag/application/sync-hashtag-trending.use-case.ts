import { scoreHashtagCandidates } from '../domain/hashtag-trending-score';
import { hashtagTrendingWindows } from '../domain/hashtag-trending-windows';
import type { HashtagTrendingRepository } from '../domain/hashtag-trending.repository';

export interface SyncHashtagTrendingResult {
  generation: number | null;
  written: number;
  candidates: number;
}

/**
 * Snapshot "Sedang dibicarakan" (#508). Dipicu Dagu lewat
 * `pnpm sync:hashtag-trending` (bukan Worker cron).
 *
 * Kandidat kosong → generation null, snapshot lama tetap dilayani.
 */
export class SyncHashtagTrendingUseCase {
  constructor(private readonly repo: HashtagTrendingRepository) {}

  async execute(now: Date = new Date()): Promise<SyncHashtagTrendingResult> {
    const windows = hashtagTrendingWindows(now);
    const candidates = await this.repo.loadCandidates(windows, now);
    const scored = scoreHashtagCandidates(candidates);
    const generation = await this.repo.replaceGeneration(
      scored.map((s) => ({
        hashtagId: s.tagId,
        tag: s.tag,
        score: s.score,
        recentAuthors: s.recentAuthors,
      })),
      now,
    );
    return {
      generation,
      written: scored.length,
      candidates: candidates.length,
    };
  }
}
