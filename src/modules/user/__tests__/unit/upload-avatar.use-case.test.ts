import { describe, it, expect, vi } from 'vitest';
import { UploadAvatarUseCase } from '../../application/use-cases/upload-avatar.use-case';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { PublicImageStoragePort } from '@/modules/public-image/application/ports/public-image-storage.port';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';

// Minimal valid 1x1 PNG bytes
const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

function makeDeps() {
  const userRepo = {
    findById: vi.fn().mockResolvedValue({
      id: 'user-1',
      deletedAt: null,
      avatarProviderFileId: 'assets/avatars/user-1/old.png',
      avatarSha: 'sha-old',
    }),
    updateAvatar: vi.fn().mockResolvedValue(undefined),
  } as unknown as UserRepository;

  const storage = {
    providerName: 'github',
    upload: vi.fn().mockResolvedValue({
      url: 'https://cdn.example.com/assets/avatars/user-1/new.png',
      path: 'assets/avatars/user-1/new.png',
      sha: 'sha-new',
    }),
    delete: vi.fn().mockResolvedValue(undefined),
  } as unknown as PublicImageStoragePort;

  const recordActivity = {
    safe: vi.fn().mockResolvedValue(undefined),
  } as unknown as RecordActivityEventUseCase;

  return { userRepo, storage, recordActivity };
}

describe('UploadAvatarUseCase (#402)', () => {
  it('mencatat user_avatar_updated dengan visibility public secara default dan tetap menghapus avatar lama', async () => {
    const { userRepo, storage, recordActivity } = makeDeps();
    const uc = new UploadAvatarUseCase(userRepo, storage, recordActivity);

    const result = await uc.execute('user-1', {
      bytes: VALID_PNG,
      mimeType: 'image/png',
      filename: 'avatar.png',
    });

    expect(result.avatarUrl).toBe('https://cdn.example.com/assets/avatars/user-1/new.png');
    expect(storage.delete).toHaveBeenCalledWith('assets/avatars/user-1/old.png', 'sha-old');
    expect(recordActivity.safe).toHaveBeenCalledWith({
      kind: 'user_avatar_updated',
      actorId: 'user-1',
      targetId: 'user-1',
      visibility: 'public',
    });
  });

  it('meneruskan visibility owner_only saat user memilih sembunyikan dari publik', async () => {
    const { userRepo, storage, recordActivity } = makeDeps();
    const uc = new UploadAvatarUseCase(userRepo, storage, recordActivity);

    await uc.execute('user-1', {
      bytes: VALID_PNG,
      mimeType: 'image/png',
      filename: 'avatar.png',
      visibility: 'owner_only',
    });

    expect(recordActivity.safe).toHaveBeenCalledWith({
      kind: 'user_avatar_updated',
      actorId: 'user-1',
      targetId: 'user-1',
      visibility: 'owner_only',
    });
  });
});
