import type { FeedTrendingRow } from './feed-trending.repository';

/** Fingerprint stabil untuk bandingkan snapshot FYP (skip tulis bila sama). */
export function feedTrendingSnapshotKey(rows: FeedTrendingRow[]): string {
  return [...rows]
    .map(
      (r) =>
        `${r.entityType}\0${r.entityId}\0${r.reason}\0${r.score.toFixed(6)}`,
    )
    .sort()
    .join('\n');
}
