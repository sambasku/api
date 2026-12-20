import { describe, expect, it, vi } from 'vitest';
import { ListHashtagTrendingUseCase } from '../../application/list-hashtag-trending.use-case';
import type { HashtagTrendingRepository } from '../../domain/hashtag-trending.repository';

describe('ListHashtagTrendingUseCase', () => {
  it('default limit 10; kosong → []', async () => {
    const repo: HashtagTrendingRepository = {
      loadCandidates: vi.fn(),
      replaceGeneration: vi.fn(),
      listActive: vi.fn().mockResolvedValue([]),
    };
    const uc = new ListHashtagTrendingUseCase(repo);
    const res = await uc.execute();
    expect(res.items).toEqual([]);
    expect(repo.listActive).toHaveBeenCalledWith(10);
  });

  it('meneruskan limit (clamp max 50)', async () => {
    const repo: HashtagTrendingRepository = {
      loadCandidates: vi.fn(),
      replaceGeneration: vi.fn(),
      listActive: vi.fn().mockResolvedValue([
        { tag: 'gawai', recentAuthors: 4 },
      ]),
    };
    const uc = new ListHashtagTrendingUseCase(repo);
    const res = await uc.execute(999);
    expect(repo.listActive).toHaveBeenCalledWith(50);
    expect(res.items).toEqual([{ tag: 'gawai', recentAuthors: 4 }]);
  });
});
