import { describe, it, expect, vi } from 'vitest';

vi.mock('@/shared/logging/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn() } }));
import {
  interleave,
  jitteredScore,
  MAX_CONSECUTIVE,
  stableUnit,
} from '../../domain/feed-trending-interleave';
import {
  FYP_MAX_ITEMS,
  ListForYouUseCase,
} from '../../application/list-for-you.use-case';
import type { TrendingFeedRow } from '../../domain/feed-trending-feed.repository';
import type { ActivityItem } from '@/modules/activity/domain/entities/activity-item.entity';

describe('interleave', () => {
  it('tidak beruntun > MAX_CONSECUTIVE selama ada bucket lain', () => {
    const mk = (k: string, n: number) => ({
      key: k,
      items: Array.from({ length: n }, (_, i) => `${k}${i}`),
    });
    const out = interleave([mk('a', 10), mk('b', 10), mk('c', 3)]);
    expect(out).toHaveLength(23);
    let run = 1;
    for (let i = 1; i < 18; i++) {
      run = out[i]![0] === out[i - 1]![0] ? run + 1 : 1;
      expect(run).toBeLessThanOrEqual(MAX_CONSECUTIVE);
    }
  });

  it('satu bucket saja tetap keluar semua', () => {
    expect(interleave([{ key: 'a', items: [1, 2, 3, 4] }])).toEqual([1, 2, 3, 4]);
  });

  it('jitter deterministik dan dalam rentang', () => {
    expect(stableUnit('x')).toBe(stableUnit('x'));
    const j = jitteredScore(0.5, 'seed');
    expect(j).toBeGreaterThanOrEqual(0.5);
    expect(j).toBeLessThan(0.6);
  });
});

const row = (type: TrendingFeedRow['entityType'], id: string, score: number): TrendingFeedRow => ({
  generation: 100,
  entityType: type,
  entityId: id,
  reason: 'viewed',
  score,
  title: id,
  slug: type === 'word' ? null : id,
  createdAt: new Date(0),
  computedAt: new Date(),
  previewImageUrl: null,
});

const fresh = (id: string): ActivityItem => ({
  id: `word_created:${id}`,
  kind: 'word',
  createdAt: new Date(),
  actor: null,
  body: id,
  subtitle: null,
  target: { type: 'word', id },
});

describe('ListForYouUseCase', () => {
  const rows = [
    ...Array.from({ length: 30 }, (_, i) => row('word', `w${i}`, 0.9 - i * 0.01)),
    ...Array.from({ length: 30 }, (_, i) => row('place', `p${i}`, 0.9 - i * 0.01)),
  ];
  const make = (r = rows, f: ActivityItem[] = [fresh('n1'), fresh('w0')]) =>
    new ListForYouUseCase(
      { listVisible: async () => r },
      { listFeed: async () => f },
    );

  it('paginasi cursor tanpa duplikat, kapped, dan dedupe trending vs baru', async () => {
    const uc = make();
    const ids: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 20; guard++) {
      const page = await uc.execute({ limit: 20, cursor });
      ids.push(...page.items.map((i) => i.id));
      if (!page.hasMore) break;
      cursor = page.nextCursor!;
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(FYP_MAX_ITEMS);
    // w0 trending menang: baris "Baru" w0 dibuang, n1 tetap ada.
    expect(ids).toContain('word_created:n1');
    expect(ids).not.toContain('word_created:w0');
  });

  it('kuliner dan karya: kind + target slug sesuai wire feed', async () => {
    const uc = new ListForYouUseCase(
      { listVisible: async () => [row('cuisine', 'pulut', 0.9), row('karya', 'lagu', 0.8)] },
      { listFeed: async () => [] },
    );
    const { items } = await uc.execute({});
    const by = Object.fromEntries(items.map((i) => [i.kind, i]));
    expect(by.culinary?.target).toEqual({ type: 'culinary', id: 'pulut' });
    expect(by.karya?.target).toEqual({ type: 'karya', id: 'lagu' });
    expect(by.culinary?.subtitle).toBe('pulut');
  });

  it('usaha, artikel, acara: kind=target type, reason going berlabel', async () => {
    const uc = new ListForYouUseCase(
      {
        listVisible: async () => [
          row('usaha', 'warung', 0.9),
          row('article', 'sejarah', 0.8),
          { ...row('event', 'hajatan', 0.7), reason: 'going' as const },
        ],
      },
      { listFeed: async () => [] },
    );
    const { items } = await uc.execute({});
    const by = Object.fromEntries(items.map((i) => [i.kind, i]));
    expect(by.usaha?.target).toEqual({ type: 'usaha', id: 'warung' });
    expect(by.article?.target).toEqual({ type: 'article', id: 'sejarah' });
    expect(by.event?.reason).toBe('trending_going');
  });

  it('reason tiap item terisi', async () => {
    const page = await make().execute({ limit: 50 });
    expect(page.items.every((i) => !!i.reason)).toBe(true);
    expect(page.items.some((i) => i.reason === 'new')).toBe(true);
  });

  it('snapshot basi (> 2 jam) = trending dilewati, hanya Baru', async () => {
    const page = await make().execute({
      limit: 50,
      now: new Date(Date.now() + 2 * 3600_000 + 5000),
    });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((i) => i.reason === 'new')).toBe(true);
  });

  it('snapshot segar tetap dipakai', async () => {
    const page = await make().execute({
      limit: 50,
      now: new Date(Date.now() + 3600_000),
    });
    expect(page.items.some((i) => i.reason === 'trending_viewed')).toBe(true);
  });

  it('cursor di luar rentang = halaman kosong, tanpa error', async () => {
    const page = await make().execute({ cursor: 'fyp:100:9999' });
    expect(page.items).toEqual([]);
    expect(page.hasMore).toBe(false);
  });

  it('snapshot kosong = hanya Baru, tanpa error', async () => {
    const page = await make([], [fresh('n1')]).execute({});
    expect(page.items.map((i) => i.reason)).toEqual(['new']);
  });

  it('cursor rusak = ValidationError', async () => {
    await expect(make().execute({ cursor: 'ngawur' })).rejects.toThrow();
  });
});
