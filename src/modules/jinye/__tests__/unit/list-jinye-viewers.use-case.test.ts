import { describe, expect, it, vi } from 'vitest';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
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

  it('404 jika jinye di luar window', async () => {
    const repo = {
      findById: vi.fn(async () => ({
        id: 'j1',
        userId: 'owner',
        status: 'published',
        createdAt: new Date(Date.now() - 26 * 60 * 60 * 1000),
      })),
      listViewers: vi.fn(),
    } as never;

    await expect(
      new ListJinyeViewersUseCase(repo).execute({
        jinyeId: 'j1',
        actorId: 'owner',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
