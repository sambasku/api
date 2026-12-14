import { describe, expect, it, vi } from 'vitest';
import { applyRelatedFromContribution } from '../../application/apply-related-from-contribution';
import type { ReplaceContentLinksUseCase } from '../../application/content-link.use-cases';

describe('applyRelatedFromContribution', () => {
  it('undefined = no-op (tidak panggil replace)', async () => {
    const execute = vi.fn();
    const replace = { execute } as unknown as ReplaceContentLinksUseCase;
    await applyRelatedFromContribution(replace, {
      anchorKind: 'karya',
      anchorId: '01KARYA',
      related: undefined,
      createdBy: '01USER',
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('array (termasuk kosong) = panggil replace', async () => {
    const execute = vi.fn().mockResolvedValue([]);
    const replace = { execute } as unknown as ReplaceContentLinksUseCase;
    await applyRelatedFromContribution(replace, {
      anchorKind: 'karya',
      anchorId: '01KARYA',
      related: [],
      createdBy: '01USER',
    });
    expect(execute).toHaveBeenCalledWith({
      anchor: { kind: 'karya', id: '01KARYA' },
      related: [],
      createdBy: '01USER',
    });
  });

  it('list non-kosong diteruskan', async () => {
    const execute = vi.fn().mockResolvedValue([]);
    const replace = { execute } as unknown as ReplaceContentLinksUseCase;
    const related = [{ kind: 'place' as const, slug: 'pantai-x' }];
    await applyRelatedFromContribution(replace, {
      anchorKind: 'karya',
      anchorId: '01KARYA',
      related,
      createdBy: null,
    });
    expect(execute).toHaveBeenCalledWith({
      anchor: { kind: 'karya', id: '01KARYA' },
      related,
      createdBy: null,
    });
  });
});