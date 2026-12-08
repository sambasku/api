import { describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/shared/errors/app-error';
import { ListJinyeViewersUseCase } from '../../application/use-cases/list-jinye-viewers.use-case';

describe('ListJinyeViewersUseCase', () => {
  it('403 jika actor bukan author', async () => {
    const repo = {
      findById: vi.fn(async () => ({
        id: 'j1',
        userId: 'owner',
        status: 'published',
        createdAt: new Date(),
      })),
      listViewers: vi.fn(),
    } as never;

    await expect(
      new ListJinyeViewersUseCase(repo).execute({
        jinyeId: 'j1',
        actorId: 'viewer',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('pemilik bisa list penonton walau jinye sudah lewat window circle', async () => {
    const listViewers = vi.fn(async () => ({
      items: [],
      nextCursor: null,
      hasMore: false,
    }));
    const repo = {
      findById: vi.fn(async () => ({
        id: 'j1',
        userId: 'owner',
        status: 'published',
        createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
      })),
      listViewers,
    } as never;

    await new ListJinyeViewersUseCase(repo).execute({
      jinyeId: 'j1',
      actorId: 'owner',
    });

    expect(listViewers).toHaveBeenCalled();
  });
});
