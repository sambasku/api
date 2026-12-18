const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_DAY = 86_400_000;

export interface HashtagTrendingWindows {
  /** Awal kemarin WIB (inclusive untuk recent). */
  recentStart: Date;
  /** Awal 6 hari sebelum recentStart (inclusive untuk baseline). */
  baselineStart: Date;
  /** Batas atas baseline = recentStart (exclusive). */
  baselineEnd: Date;
}

/**
 * Jendela skor hashtag:
 * - recent = hari WIB ini + kemarin (dari midnight kemarin WIB → now)
 * - baseline = 6 hari kalender sebelum recentStart
 */
export function hashtagTrendingWindows(now: Date): HashtagTrendingWindows {
  const wibMs = now.getTime() + WIB_OFFSET_MS;
  const ymd = new Date(wibMs).toISOString().slice(0, 10);
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const todayStartUtc = Date.UTC(y, m - 1, d) - WIB_OFFSET_MS;
  const recentStartMs = todayStartUtc - MS_DAY;
  const baselineStartMs = recentStartMs - 6 * MS_DAY;
  return {
    recentStart: new Date(recentStartMs),
    baselineStart: new Date(baselineStartMs),
    baselineEnd: new Date(recentStartMs),
  };
}
