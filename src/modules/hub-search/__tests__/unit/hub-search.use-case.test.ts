import { describe, expect, it, vi } from 'vitest';
import { HubSearchUseCase } from '../../application/hub-search.use-case';
import type { HubSearchRepository } from '../../domain/hub-search.repository';

function makeRepo(
  overrides: Partial<HubSearchRepository> = {},
): HubSearchRepository {
  return {
    searchHashtags: vi.fn().mockResolvedValue([]),
    searchContent: vi.fn().mockResolvedValue([]),
    searchExplore: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

describe('HubSearchUseCase', () => {
  it('q kosong → items [] tanpa hit repo', async () => {
    const repo = makeRepo();
    const suggestUsers = { execute: vi.fn() };
    const searchWords = { execute: vi.fn() };
    const uc = new HubSearchUseCase(
      repo,
      suggestUsers as never,
      searchWords as never,
    );

    const result = await uc.execute({ q: '  ' });

    expect(result.items).toEqual([]);
    expect(repo.searchHashtags).not.toHaveBeenCalled();
    expect(suggestUsers.execute).not.toHaveBeenCalled();
    expect(searchWords.execute).not.toHaveBeenCalled();
  });

  it('kinds=hashtag → prefix normalize + map items', async () => {
    const repo = makeRepo({
      searchHashtags: vi.fn().mockResolvedValue([
        { id: 't1', tag: 'gawai' },
        { id: 't2', tag: 'gawairaya' },
      ]),
    });
    const uc = new HubSearchUseCase(
      repo,
      { execute: vi.fn() } as never,
      { execute: vi.fn() } as never,
    );

    const result = await uc.execute({
      q: '#Gawai',
      kinds: 'hashtag',
      limit: 5,
    });

    expect(repo.searchHashtags).toHaveBeenCalledWith('gawai', 5);
    expect(result.kinds).toEqual(['hashtag']);
    expect(result.items).toEqual([
      { kind: 'hashtag', id: 't1', tag: 'gawai' },
      { kind: 'hashtag', id: 't2', tag: 'gawairaya' },
    ]);
  });

  it('kinds=user → slice ke limit', async () => {
    const suggestUsers = {
      execute: vi.fn().mockResolvedValue([
        {
          id: 'u1',
          username: 'budi',
          displayName: 'Budi',
          avatarUrl: null,
        },
        {
          id: 'u2',
          username: 'budiman',
          displayName: 'Budiman',
          avatarUrl: 'x',
        },
      ]),
    };
    const uc = new HubSearchUseCase(
      makeRepo(),
      suggestUsers as never,
      { execute: vi.fn() } as never,
    );

    const result = await uc.execute({
      q: 'bu',
      kinds: 'user',
      limit: 1,
      viewerId: 'viewer1',
    });

    expect(suggestUsers.execute).toHaveBeenCalledWith('bu', 'viewer1');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ kind: 'user', username: 'budi' });
  });

  it('kinds=word → recordMiss false', async () => {
    const searchWords = {
      execute: vi.fn().mockResolvedValue({
        items: [{ id: 'w1', lemma: 'makatn' }],
        nextCursor: null,
        hasMore: false,
        meta: { limit: 3, next_cursor: null, has_more: false },
      }),
    };
    const uc = new HubSearchUseCase(
      makeRepo(),
      { execute: vi.fn() } as never,
      searchWords as never,
    );

    const result = await uc.execute({ q: 'mak', kinds: 'word', limit: 3 });

    expect(searchWords.execute).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'mak', limit: 3, recordMiss: false }),
    );
    expect(result.items).toEqual([{ kind: 'word', id: 'w1', lemma: 'makatn' }]);
  });

  it('kinds=content → map sourceKind', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const repo = makeRepo({
      searchContent: vi.fn().mockResolvedValue([
        {
          sourceKind: 'jinye',
          id: 'j1',
          preview: 'halo #gawai',
          createdAt,
        },
      ]),
    });
    const uc = new HubSearchUseCase(
      repo,
      { execute: vi.fn() } as never,
      { execute: vi.fn() } as never,
    );

    const result = await uc.execute({ q: 'gawai', kinds: 'content' });

    expect(result.items).toEqual([
      {
        kind: 'content',
        sourceKind: 'jinye',
        id: 'j1',
        preview: 'halo #gawai',
        createdAt,
      },
    ]);
  });

  it('kinds=explore → map sourceKind + slug', async () => {
    const createdAt = new Date('2026-01-02T00:00:00.000Z');
    const repo = makeRepo({
      searchExplore: vi.fn().mockResolvedValue([
        {
          sourceKind: 'usaha',
          id: 'u1',
          preview: 'Warung Makatn',
          slug: 'warung-makatn',
          createdAt,
        },
      ]),
    });
    const uc = new HubSearchUseCase(
      repo,
      { execute: vi.fn() } as never,
      { execute: vi.fn() } as never,
    );

    const result = await uc.execute({ q: 'warung', kinds: 'explore' });

    expect(repo.searchExplore).toHaveBeenCalledWith('warung', 10);
    expect(result.items).toEqual([
      {
        kind: 'explore',
        sourceKind: 'usaha',
        id: 'u1',
        preview: 'Warung Makatn',
        slug: 'warung-makatn',
        createdAt,
      },
    ]);
  });
});
