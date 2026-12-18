import { describe, expect, it, vi } from 'vitest';
import { SyncHashtagTrendingUseCase } from '../../application/sync-hashtag-trending.use-case';
import type { HashtagTrendingRepository } from '../../domain/hashtag-trending.repository';

describe('SyncHashtagTrendingUseCase', () => {
  it('menulis generation dari kandidat yang lolos ambang', async () => {
    const repo: HashtagTrendingRepository = {
      loadCandidates: vi.fn().mockResolvedValue([
        {
          tagId: 't1',
          tag: 'gawai',
          recentAuthors: 5,
          baselineAuthors: 0,
        },
        {
          tagId: 't2',
          tag: 'sepi',
          recentAuthors: 1,
          baselineAuthors: 0,
        },
      ]),
      replaceGeneration: vi.fn().mockResolvedValue(1700000000),
      listActive: vi.fn(),
    };
    const uc = new SyncHashtagTrendingUseCase(repo);
    const now = new Date('2026-12-18T03:00:00.000Z');
    const res = await uc.execute(now);

    expect(res).toEqual({
      generation: 1700000000,
      written: 1,
      candidates: 2,
    });
    expect(repo.replaceGeneration).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          hashtagId: 't1',
          tag: 'gawai',
          recentAuthors: 5,
        }),
      ],
      now,
    );
  });

  it('kandidat kosong → generation null, replace tetap dipanggil dengan []', async () => {
    const repo: HashtagTrendingRepository = {
      loadCandidates: vi.fn().mockResolvedValue([]),
      replaceGeneration: vi.fn().mockResolvedValue(null),
      listActive: vi.fn(),
    };
    const uc = new SyncHashtagTrendingUseCase(repo);
    const res = await uc.execute();
    expect(res.generation).toBeNull();
    expect(res.written).toBe(0);
    expect(repo.replaceGeneration).toHaveBeenCalledWith([], expect.any(Date));
  });
});
