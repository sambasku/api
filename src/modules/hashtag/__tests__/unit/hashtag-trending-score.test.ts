import { describe, expect, it } from 'vitest';
import {
  MIN_RECENT_AUTHORS,
  TOP_TRENDING,
  hashtagVelocityRaw,
  scoreHashtagCandidates,
  type HashtagTrendingCandidate,
} from '../../domain/hashtag-trending-score';
import { hashtagTrendingWindows } from '../../domain/hashtag-trending-windows';

const cand = (
  p: Partial<HashtagTrendingCandidate> & { tagId: string; tag: string },
): HashtagTrendingCandidate => ({
  recentAuthors: 0,
  baselineAuthors: 0,
  ...p,
});

describe('scoreHashtagCandidates', () => {
  it('menolak di bawah ambang recent authors', () => {
    const out = scoreHashtagCandidates([
      cand({ tagId: 'a', tag: 'a', recentAuthors: MIN_RECENT_AUTHORS - 1 }),
      cand({ tagId: 'b', tag: 'b', recentAuthors: MIN_RECENT_AUTHORS }),
    ]);
    expect(out.map((s) => s.tagId)).toEqual(['b']);
  });

  it('velocity: lonjakan mengalahkan volume datar', () => {
    const out = scoreHashtagCandidates([
      // 60 author / 2 hari, baseline 6 hari = 180 → datar
      cand({ tagId: 'flat', tag: 'flat', recentAuthors: 60, baselineAuthors: 180 }),
      // 30 author / 2 hari, baseline 0 → meledak
      cand({ tagId: 'spike', tag: 'spike', recentAuthors: 30, baselineAuthors: 0 }),
    ]);
    expect(out[0]?.tagId).toBe('spike');
  });

  it('smoothing: recent kecil tanpa baseline tidak mengalahkan volume besar', () => {
    const out = scoreHashtagCandidates([
      cand({ tagId: 'tiny', tag: 'tiny', recentAuthors: 3 }),
      cand({ tagId: 'big', tag: 'big', recentAuthors: 50 }),
    ]);
    expect(out.map((s) => s.tagId)).toEqual(['big', 'tiny']);
  });

  it('memotong ke TOP_TRENDING', () => {
    const many = Array.from({ length: TOP_TRENDING + 20 }, (_, i) =>
      cand({
        tagId: `t${i}`,
        tag: `t${i}`,
        recentAuthors: MIN_RECENT_AUTHORS + i,
      }),
    );
    expect(scoreHashtagCandidates(many)).toHaveLength(TOP_TRENDING);
  });

  it('menyimpan recentAuthors di hasil', () => {
    const [row] = scoreHashtagCandidates([
      cand({ tagId: 'g', tag: 'gawai', recentAuthors: 5, baselineAuthors: 1 }),
    ]);
    expect(row?.recentAuthors).toBe(5);
    expect(row?.score).toBeCloseTo(hashtagVelocityRaw(5, 1));
  });
});

describe('hashtagTrendingWindows', () => {
  it('recent = midnight kemarin WIB; baseline 6 hari sebelumnya', () => {
    // 2026-12-18 10:00 WIB = 2026-12-18 03:00 UTC
    const now = new Date('2026-12-18T03:00:00.000Z');
    const w = hashtagTrendingWindows(now);
    // today WIB start = 2026-12-17 17:00 UTC; yesterday = 2026-12-16 17:00 UTC
    expect(w.recentStart.toISOString()).toBe('2026-12-16T17:00:00.000Z');
    expect(w.baselineEnd.toISOString()).toBe(w.recentStart.toISOString());
    expect(w.baselineStart.toISOString()).toBe('2026-12-10T17:00:00.000Z');
  });
});
