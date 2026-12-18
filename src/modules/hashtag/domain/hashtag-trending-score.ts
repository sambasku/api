/** Ambang masuk trending: penulis unik di jendela recent. */
export const MIN_RECENT_AUTHORS = 3;
/** Smoothing velocity (sama FYP H8). */
export const VELOCITY_SMOOTHING = 3;
/** Snapshot max baris per generation. */
export const TOP_TRENDING = 50;
/** Recent = 2 hari kalender WIB; baseline = 6 hari sebelum itu → skala ke 2 hari. */
const BASELINE_SCALE = 2 / 6;

export interface HashtagTrendingCandidate {
  tagId: string;
  tag: string;
  recentAuthors: number;
  baselineAuthors: number;
}

export interface ScoredHashtag {
  tagId: string;
  tag: string;
  /** Skor mentah velocity (bukan percentile; v1 satu reason). */
  score: number;
  recentAuthors: number;
}

export function hashtagVelocityRaw(
  recentAuthors: number,
  baselineAuthors: number,
): number {
  const baseline = baselineAuthors * BASELINE_SCALE;
  return (
    ((recentAuthors + VELOCITY_SMOOTHING) / (baseline + VELOCITY_SMOOTHING)) *
    Math.log1p(recentAuthors)
  );
}

/**
 * Filter `recent >= MIN_RECENT_AUTHORS`, urut skor mentah turun, potong
 * `TOP_TRENDING`.
 */
export function scoreHashtagCandidates(
  candidates: HashtagTrendingCandidate[],
): ScoredHashtag[] {
  return candidates
    .filter((c) => c.recentAuthors >= MIN_RECENT_AUTHORS)
    .map((c) => ({
      tagId: c.tagId,
      tag: c.tag,
      recentAuthors: c.recentAuthors,
      score: hashtagVelocityRaw(c.recentAuthors, c.baselineAuthors),
    }))
    .sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag))
    .slice(0, TOP_TRENDING);
}
