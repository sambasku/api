import { scoreCandidates } from '../domain/feed-trending-score';
import type { FeedTrendingSource } from '../domain/feed-trending-source';
import type {
  FeedTrendingRepository,
  FeedTrendingRow,
} from '../domain/feed-trending.repository';

export interface SyncFeedTrendingResult {
  generation: number | null;
  /** Jumlah baris tertulis per tipe entitas. */
  byType: Record<string, number>;
}

/**
 * Hitung snapshot chip Rekomendasi (#472). Dipicu Dagu lewat
 * `pnpm sync:feed-trending` (bukan Worker cron).
 *
 * Satu sumber gagal = seluruh run gagal (error dilempar, Dagu menandai run
 * gagal) dan snapshot lama tetap dilayani. Snapshot parsial lebih buruk dari
 * snapshot basi: satu tipe entitas akan hilang dari feed.
 */
export class SyncFeedTrendingUseCase {
  constructor(
    private readonly sources: FeedTrendingSource[],
    private readonly repo: FeedTrendingRepository,
  ) {}

  async execute(now: Date = new Date()): Promise<SyncFeedTrendingResult> {
    const rows: FeedTrendingRow[] = [];
    const byType: Record<string, number> = {};

    for (const source of this.sources) {
      const scored = scoreCandidates(await source.loadCandidates(now));
      byType[source.entityType] = scored.length;
      for (const s of scored) {
        rows.push({
          entityType: source.entityType,
          entityId: s.entityId,
          reason: s.reason,
          score: s.score,
        });
      }
    }

    const generation = await this.repo.replaceGeneration(rows, now);
    return { generation, byType };
  }
}
