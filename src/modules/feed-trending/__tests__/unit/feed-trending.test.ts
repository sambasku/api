import { describe, it, expect, vi } from 'vitest';
import {
  MIN_UNIQUE_COMMENTERS,
  MIN_UNIQUE_VIEWERS,
  TOP_PER_TYPE,
  mergeSignals,
  scoreCandidates,
  type TrendingCandidate,
} from '../../domain/feed-trending-score';
import { SyncFeedTrendingUseCase } from '../../application/sync-feed-trending.use-case';
import type { FeedTrendingSource } from '../../domain/feed-trending-source';
import type { FeedTrendingRepository } from '../../domain/feed-trending.repository';

const cand = (p: Partial<TrendingCandidate> & { entityId: string }): TrendingCandidate => ({
  recentViewers: 0,
  baselineViewers: 0,
  recentCommenters: 0,
  ...p,
});

describe('scoreCandidates (H7, H8)', () => {
  it('menolak entitas di bawah ambang unique viewer dan commenter', () => {
    const out = scoreCandidates([
      cand({ entityId: 'a', recentViewers: MIN_UNIQUE_VIEWERS - 1 }),
      cand({ entityId: 'b', recentCommenters: MIN_UNIQUE_COMMENTERS - 1 }),
    ]);
    expect(out).toEqual([]);
  });

  it('velocity: lonjakan di atas baseline mengalahkan volume tinggi yang datar', () => {
    const out = scoreCandidates([
      // 60 viewer 2 hari, baseline 6 hari = 180 (10/hari) -> datar
      cand({ entityId: 'flat', recentViewers: 60, baselineViewers: 180 }),
      // 30 viewer 2 hari, baseline 0 -> baru meledak
      cand({ entityId: 'spike', recentViewers: 30, baselineViewers: 0 }),
    ]);
    expect(out[0].entityId).toBe('spike');
  });

  it('smoothing: 5 viewer tanpa baseline tidak melampaui 50 viewer dengan baseline sama', () => {
    const out = scoreCandidates([
      cand({ entityId: 'tiny', recentViewers: 5 }),
      cand({ entityId: 'big', recentViewers: 50 }),
    ]);
    expect(out.map((s) => s.entityId)).toEqual(['big', 'tiny']);
  });

  it('satu baris per entitas: reason dengan percentile tertinggi menang', () => {
    const out = scoreCandidates([
      cand({ entityId: 'a', recentViewers: 5, recentCommenters: 9 }),
      cand({ entityId: 'b', recentViewers: 40 }),
      cand({ entityId: 'c', recentCommenters: 2 }),
    ]);
    expect(new Set(out.map((s) => s.entityId)).size).toBe(out.length);
    expect(out.find((s) => s.entityId === 'a')?.reason).toBe('commented');
    for (const s of out) {
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(1);
    }
  });

  it('memotong ke TOP_PER_TYPE', () => {
    const many = Array.from({ length: TOP_PER_TYPE + 20 }, (_, i) =>
      cand({ entityId: `e${i}`, recentViewers: MIN_UNIQUE_VIEWERS + i }),
    );
    expect(scoreCandidates(many)).toHaveLength(TOP_PER_TYPE);
  });
});

describe('mergeSignals', () => {
  it('menggabung views dan commenters per entityId', () => {
    const out = mergeSignals(
      [{ entityId: 'a', recent: 7, baseline: 3 }],
      [
        { entityId: 'a', commenters: 2 },
        { entityId: 'b', commenters: 4 },
      ],
    );
    expect(out).toEqual([
      { entityId: 'a', recentViewers: 7, baselineViewers: 3, recentCommenters: 2 },
      { entityId: 'b', recentViewers: 0, baselineViewers: 0, recentCommenters: 4 },
    ]);
  });
});

describe('SyncFeedTrendingUseCase', () => {
  const source = (entityType: string, c: TrendingCandidate[]): FeedTrendingSource => ({
    entityType,
    loadCandidates: vi.fn().mockResolvedValue(c),
  });

  it('menulis satu generation gabungan semua sumber', async () => {
    const repo: FeedTrendingRepository = { replaceGeneration: vi.fn().mockResolvedValue(123) };
    const uc = new SyncFeedTrendingUseCase(
      [
        source('word', [cand({ entityId: 'w1', recentViewers: 10 })]),
        source('place', [cand({ entityId: 'p1', recentCommenters: 3 })]),
      ],
      repo,
    );
    const res = await uc.execute(new Date('2026-12-16T00:00:00Z'));
    expect(res).toEqual({ generation: 123, byType: { word: 1, place: 1 } });
    const rows = vi.mocked(repo.replaceGeneration).mock.calls[0][0];
    expect(rows.map((r) => `${r.entityType}:${r.entityId}:${r.reason}`).sort()).toEqual([
      'place:p1:commented',
      'word:w1:viewed',
    ]);
  });

  it('sumber gagal = run gagal, snapshot lama tidak ditimpa', async () => {
    const repo: FeedTrendingRepository = { replaceGeneration: vi.fn() };
    const bad: FeedTrendingSource = {
      entityType: 'place',
      loadCandidates: vi.fn().mockRejectedValue(new Error('db down')),
    };
    const uc = new SyncFeedTrendingUseCase(
      [source('word', [cand({ entityId: 'w1', recentViewers: 10 })]), bad],
      repo,
    );
    await expect(uc.execute()).rejects.toThrow('db down');
    expect(repo.replaceGeneration).not.toHaveBeenCalled();
  });
});

describe('sinyal dicari (#472 Phase 3)', () => {
  const cand = (entityId: string, searchers: number, baseline = 0) => ({
    entityId,
    recentViewers: 0,
    baselineViewers: 0,
    recentCommenters: 0,
    recentSearchers: searchers,
    baselineSearchers: baseline,
  });

  it('di bawah ambang pencari tidak masuk; di atas ambang reason=searched', () => {
    const out = scoreCandidates([cand('a', 2), cand('b', 3), cand('c', 9)]);
    expect(out.map((o) => `${o.entityId}:${o.reason}`)).toEqual(['c:searched', 'b:searched']);
  });

  it('lonjakan mengalahkan yang selalu ramai', () => {
    const out = scoreCandidates([cand('steady', 6, 60), cand('spike', 6, 0)]);
    expect(out[0]!.entityId).toBe('spike');
  });

  it('mergeSignals membawa sinyal pencarian', () => {
    const [c] = mergeSignals([], [], [{ entityId: 'x', recent: 4, baseline: 2 }]);
    expect(c).toMatchObject({ entityId: 'x', recentSearchers: 4, baselineSearchers: 2 });
  });
});

describe('acara: going + boost (#472 phase 4)', () => {
  const cand = (entityId: string, goers: number, boost = 1) => ({
    entityId,
    recentViewers: 0,
    baselineViewers: 0,
    recentCommenters: 0,
    recentGoers: goers,
    boost,
  });

  it('di bawah ambang tidak masuk; di atas ambang reason=going', () => {
    const out = scoreCandidates([cand('a', 2), cand('b', 3)]);
    expect(out.map((o) => `${o.entityId}:${o.reason}`)).toEqual(['b:going']);
  });

  it('boost mengangkat acara yang lebih dekat walau goers lebih sedikit', () => {
    const out = scoreCandidates([cand('far', 6, 1), cand('near', 4, 2)]);
    expect(out[0]!.entityId).toBe('near');
  });

  it('eventBoost: berlangsung = 2, 14 hari lagi = 1, antara = linear', async () => {
    const { eventBoost } = await import('../../infrastructure/sources/event.source');
    const now = new Date('2026-12-16T00:00:00Z');
    const at = (days: number) => new Date(now.getTime() + days * 86_400_000);
    expect(eventBoost(at(-1), now)).toBe(2);
    expect(eventBoost(at(14), now)).toBe(1);
    expect(eventBoost(at(7), now)).toBeCloseTo(1.5);
  });
});

describe('pantun: reacted (#472 phase 5)', () => {
  const cand = (entityId: string, reactors: number) => ({
    entityId,
    recentViewers: 0,
    baselineViewers: 0,
    recentCommenters: 0,
    recentReactors: reactors,
  });

  it('di bawah ambang tidak masuk; di atas ambang reason=reacted', () => {
    const out = scoreCandidates([cand('a', 2), cand('b', 3)]);
    expect(out.map((o) => `${o.entityId}:${o.reason}`)).toEqual(['b:reacted']);
  });

  it('mergeSignals membawa pemberi reaksi', () => {
    const [c] = mergeSignals([], [], [], [], [{ entityId: 'x', reactors: 5 }]);
    expect(c).toMatchObject({ entityId: 'x', recentReactors: 5 });
  });
});
