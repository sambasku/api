import { describe, it, expect, vi } from 'vitest';
import { UpdateActivityEventVisibilityUseCase } from '../../application/use-cases/update-activity-event-visibility.use-case';
import type { ActivityEventRepository } from '../../domain/repositories/activity-event.repository';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/shared/errors/app-error';

describe('UpdateActivityEventVisibilityUseCase (#402)', () => {
  it('mengembalikan id dan visibility saat update berhasil', async () => {
    const repo = {
      updateVisibilityByOwner: vi.fn().mockResolvedValue('updated'),
    } as unknown as ActivityEventRepository;
    const uc = new UpdateActivityEventVisibilityUseCase(repo);

    const res = await uc.execute('ev-1', 'user-1', 'owner_only');
    expect(res).toEqual({ id: 'ev-1', visibility: 'owner_only' });
    expect(repo.updateVisibilityByOwner).toHaveBeenCalledWith('ev-1', 'user-1', 'owner_only');
  });

  it('melempar NotFoundError saat event tidak ditemukan', async () => {
    const repo = {
      updateVisibilityByOwner: vi.fn().mockResolvedValue('not_found'),
    } as unknown as ActivityEventRepository;
    const uc = new UpdateActivityEventVisibilityUseCase(repo);

    await expect(uc.execute('ev-missing', 'user-1', 'public')).rejects.toThrow(NotFoundError);
  });

  it('melempar ForbiddenError saat user bukan pemilik event', async () => {
    const repo = {
      updateVisibilityByOwner: vi.fn().mockResolvedValue('forbidden'),
    } as unknown as ActivityEventRepository;
    const uc = new UpdateActivityEventVisibilityUseCase(repo);

    await expect(uc.execute('ev-1', 'user-2', 'owner_only')).rejects.toThrow(ForbiddenError);
  });

  it('melempar BadRequestError saat kind event tidak mendukung ubah visibilitas', async () => {
    const repo = {
      updateVisibilityByOwner: vi.fn().mockResolvedValue('unsupported'),
    } as unknown as ActivityEventRepository;
    const uc = new UpdateActivityEventVisibilityUseCase(repo);

    await expect(uc.execute('ev-word', 'user-1', 'owner_only')).rejects.toThrow(BadRequestError);
  });
});
