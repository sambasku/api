import { describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '@/shared/errors/app-error';
import { RecordJinyeViewUseCase } from '../../application/use-cases/record-jinye-view.use-case';

describe('RecordJinyeViewUseCase', () => {
  it('404 jika jinye tidak ada', async () => {
    const repo = {
      findById: vi.fn(async () => null),
      markViewed: vi.fn(),
    } as never;

    await expect(
      new RecordJinyeViewUseCase(repo).execute({
        jinyeId: 'j1',
        viewerId: 'u1',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('record view untuk jinye published dalam window', async () => {
    const mockMarkViewed = vi.fn(async () => 'recorded');
    const repo = {
      findById: vi.fn(async () => ({
        id: 'j1',
        userId: 'u2',
        status: 'published',
        createdAt: new Date(),
      })),
      markViewed: mockMarkViewed,
    } as never;

    await new RecordJinyeViewUseCase(repo).execute({
      jinyeId: 'j1',
      viewerId: 'u1',
    });

    expect(mockMarkViewed).toHaveBeenCalledWith({
      jinyeId: 'j1',
      viewerId: 'u1',
    });
  });
});
