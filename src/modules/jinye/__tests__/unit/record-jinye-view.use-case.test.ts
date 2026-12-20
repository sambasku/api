import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '@/shared/errors/app-error';
import { RecordJinyeViewUseCase } from '../../application/use-cases/record-jinye-view.use-case';

describe('RecordJinyeViewUseCase', () => {
  it('404 jika jinye tidak ada / bukan published', async () => {
    const repo = {
      markViewed: vi.fn(async () => 'missing' as const),
    };

    await expect(
      new RecordJinyeViewUseCase(repo).execute({
        jinyeId: 'j1',
        viewerId: 'u1',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('record view untuk jinye published', async () => {
    const mockMarkViewed = vi.fn(async () => 'recorded' as const);
    const repo = { markViewed: mockMarkViewed };

    await new RecordJinyeViewUseCase(repo).execute({
      jinyeId: 'j1',
      viewerId: 'u1',
    });

    expect(mockMarkViewed).toHaveBeenCalledWith({
      jinyeId: 'j1',
      viewerId: 'u1',
    });
  });

  it('self-view / already seen = noop tanpa error', async () => {
    const repo = {
      markViewed: vi.fn(async () => 'noop' as const),
    };

    await expect(
      new RecordJinyeViewUseCase(repo).execute({
        jinyeId: 'j1',
        viewerId: 'u1',
      }),
    ).resolves.toBeUndefined();
  });
});
