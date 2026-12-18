import type { HashtagTrendingRow } from './hashtag-trending.repository';

/** Fingerprint stabil untuk bandingkan snapshot hashtag trending. */
export function hashtagTrendingSnapshotKey(rows: HashtagTrendingRow[]): string {
  return [...rows]
    .map(
      (r) =>
        `${r.hashtagId}\0${r.tag}\0${r.score.toFixed(6)}\0${r.recentAuthors}`,
    )
    .sort()
    .join('\n');
}
