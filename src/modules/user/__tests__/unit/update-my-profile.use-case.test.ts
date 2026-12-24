import { describe, it, expect, vi } from 'vitest';
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from '@/shared/errors/app-error';
import {
  GetMyProfileUseCase,
  UpdateMyProfileUseCase,
} from '../../application/use-cases/update-my-profile.use-case';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { User } from '@/modules/auth/domain/entities/user.entity';
import type { Region } from '@/modules/region/domain/entities/region.entity';
import type { RegionRepository } from '@/modules/region/domain/repositories/region.repository';

const USER_ID = '01TESTMEPROFILE0000000001';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    username: 'budi',
    displayName: 'budi',
    bio: null,
    speakerStatus: null,
    regionId: null,
    villageId: null,
    email: 'budi@test.com',
    phone: null,
    passwordHash: 'hash',
    roles: ['contributor'],
    role: 'contributor',
    isActive: true,
    emailVerified: true,
    readContributionGuideAt: null,
    levelSeen: 1,
    notifyStreakReminder: true,
    notifyLevelUp: true,
    avatarUrl: null,
    avatarProvider: null,
    avatarProviderFileId: null,
    avatarSha: null,
    createdAt: new Date(),
    updatedAt: null,
    deletedAt: null,
    canContribute: true,
    contributeMutedUntil: null,
    ...overrides,
    displayedRoleBadge: overrides.displayedRoleBadge ?? null,
    isTeam: overrides.isTeam ?? false,
    teamAs: overrides.teamAs ?? null,
    teamNote: overrides.teamNote ?? null,
    teamSortOrder: overrides.teamSortOrder ?? null,
  };
}

describe('GetMyProfileUseCase', () => {
  it('mengembalikan field editor', async () => {
    const user = makeUser({ displayName: 'Budi Santoso', bio: 'Kontributor Sambas' });
    const userRepo = { findById: vi.fn().mockResolvedValue(user) } as unknown as UserRepository;
    const result = await new GetMyProfileUseCase(userRepo).execute(USER_ID);
    expect(result).toEqual({
      username: 'budi',
      displayName: 'Budi Santoso',
      bio: 'Kontributor Sambas',
      speakerStatus: null,
      regionId: null,
      villageId: null,
      avatarUrl: null,
      hasReadContributionGuide: false,
      requiresConsent: false,
      notifyStreakReminder: true,
      notifyLevelUp: true,
      isVerifier: false,
      isSponsor: false,
      sponsorTier: null,
      displayedRoleBadge: null,
      phone: null,
      usernameChangedAt: null,
      usernameChangeAllowedAt: null,
      usernameChangeCooldownDays: 7,
      leveling: {
        points: 0,
        level: 1,
        nextLevelPoints: 20,
        titleCode: 'peninjau',
        exploration: 0,
        accuracy: 0,
        depth: 0,
        streakDays: 0,
        streakActiveToday: false,
      },
    });
  });

  it('sudah baca guide → has_read_contribution_guide true', async () => {
    const user = makeUser({ readContributionGuideAt: new Date() });
    const userRepo = { findById: vi.fn().mockResolvedValue(user) } as unknown as UserRepository;
    const result = await new GetMyProfileUseCase(userRepo).execute(USER_ID);
    expect(result.hasReadContributionGuide).toBe(true);
  });
});

function makeRegion(overrides: Partial<Region> & Pick<Region, 'id' | 'type'>): Region {
  return {
    slug: overrides.id,
    name: overrides.id,
    parentId: null,
    code: null,
    adm1Code: null,
    adm2Code: null,
    adm3Code: null,
    adm4Code: null,
    wikipediaUrl: null,
    lat: null,
    lng: null,
    status: 'published',
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: null,
    ...overrides,
  };
}

function makeRegionRepo(items: Region[] = []): RegionRepository {
  const byRef = (ref: string) =>
    items.find((item) => item.id === ref || item.slug === ref) ?? null;
  return {
    findById: vi.fn(async (id: string) => items.find((item) => item.id === id) ?? null),
    findByIdOrSlug: vi.fn(async (ref: string) => byRef(ref)),
  } as unknown as RegionRepository;
}

describe('UpdateMyProfileUseCase', () => {
  const regionRepo = makeRegionRepo();

  it('memanggil updateProfile', async () => {
    const updated = makeUser({ displayName: 'Nama Baru', bio: 'Bio baru' });
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser()),
      updateProfile: vi.fn().mockResolvedValue(updated),
    } as unknown as UserRepository;

    const result = await new UpdateMyProfileUseCase(userRepo, regionRepo).execute(USER_ID, {
      displayName: 'Nama Baru',
      bio: 'Bio baru',
    });

    expect(userRepo.updateProfile).toHaveBeenCalledWith(USER_ID, {
      displayName: 'Nama Baru',
      bio: 'Bio baru',
    });
    expect(result.displayName).toBe('Nama Baru');
    expect(result.bio).toBe('Bio baru');
  });

  it('menyimpan speaker_status native', async () => {
    const updated = makeUser({ speakerStatus: 'native' });
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser()),
      updateProfile: vi.fn().mockResolvedValue(updated),
    } as unknown as UserRepository;

    const result = await new UpdateMyProfileUseCase(userRepo, regionRepo).execute(
      USER_ID,
      { speakerStatus: 'native' },
    );

    expect(userRepo.updateProfile).toHaveBeenCalledWith(USER_ID, {
      speakerStatus: 'native',
    });
    expect(result.speakerStatus).toBe('native');
  });

  it('tap Mengerti → set read_contribution_guide_at', async () => {
    const updated = makeUser({ readContributionGuideAt: new Date() });
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser()),
      updateProfile: vi.fn().mockResolvedValue(updated),
    } as unknown as UserRepository;

    const result = await new UpdateMyProfileUseCase(userRepo, regionRepo).execute(USER_ID, {
      hasReadContributionGuide: true,
    });

    const arg = vi.mocked(userRepo.updateProfile).mock.calls[0][1];
    expect(arg.readContributionGuideAt).toBeInstanceOf(Date);
    expect(result.hasReadContributionGuide).toBe(true);
  });

  it('sudah baca → tidak set ulang timestamp', async () => {
    const readAt = new Date('2026-01-01T00:00:00Z');
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ readContributionGuideAt: readAt })),
      updateProfile: vi.fn().mockResolvedValue(makeUser({ readContributionGuideAt: readAt })),
    } as unknown as UserRepository;

    await new UpdateMyProfileUseCase(userRepo, regionRepo).execute(USER_ID, {
      hasReadContributionGuide: true,
    });

    const arg = vi.mocked(userRepo.updateProfile).mock.calls[0][1];
    expect(arg.readContributionGuideAt).toBeUndefined();
  });

  it('sesi invalid → UNAUTHORIZED', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue(null),
      updateProfile: vi.fn(),
    } as unknown as UserRepository;

    await expect(
      new UpdateMyProfileUseCase(userRepo, regionRepo).execute(USER_ID, { displayName: 'x' }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(userRepo.updateProfile).not.toHaveBeenCalled();
  });

  it('desa tanpa kecamatan ditolak', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser()),
      updateProfile: vi.fn(),
    } as unknown as UserRepository;

    await expect(
      new UpdateMyProfileUseCase(userRepo, makeRegionRepo()).execute(USER_ID, {
        villageId: 'pemangkat/perapakan',
      }),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(userRepo.updateProfile).not.toHaveBeenCalled();
  });

  it('desa yang induknya cocok disimpan (slug → ULID)', async () => {
    const kecUlid = '01KECAMATANPEMangkat00001';
    const desaUlid = '01DESAPERAPAKAN0000000001';
    const updated = makeUser({ regionId: kecUlid, villageId: desaUlid });
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser()),
      updateProfile: vi.fn().mockResolvedValue(updated),
    } as unknown as UserRepository;
    const regions = makeRegionRepo([
      makeRegion({ id: kecUlid, slug: 'pemangkat', type: 'kecamatan' }),
      makeRegion({
        id: desaUlid,
        slug: 'pemangkat/perapakan',
        type: 'desa',
        parentId: kecUlid,
      }),
    ]);

    const result = await new UpdateMyProfileUseCase(userRepo, regions).execute(USER_ID, {
      regionId: 'pemangkat',
      villageId: 'pemangkat/perapakan',
    });

    expect(userRepo.updateProfile).toHaveBeenCalledWith(USER_ID, {
      regionId: kecUlid,
      villageId: desaUlid,
    });
    expect(result.regionId).toBe(kecUlid);
    expect(result.villageId).toBe(desaUlid);
  });

  it('desa di kecamatan lain ditolak, termasuk saat region lama dipakai', async () => {
    const kecUlid = '01KECAMATANPEMangkat00001';
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ regionId: kecUlid })),
      updateProfile: vi.fn(),
    } as unknown as UserRepository;
    const regions = makeRegionRepo([
      makeRegion({ id: kecUlid, slug: 'pemangkat', type: 'kecamatan' }),
      makeRegion({
        id: '01DESAJAWAI00000000000001',
        slug: 'jawai/sarang-burung',
        type: 'desa',
        parentId: '01KECAMATANJAWAI000000001',
      }),
    ]);

    await expect(
      new UpdateMyProfileUseCase(userRepo, regions).execute(USER_ID, {
        villageId: 'jawai/sarang-burung',
      }),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(userRepo.updateProfile).not.toHaveBeenCalled();
  });

  it('ganti username tersedia → updateProfile dipanggil', async () => {
    const updated = makeUser({ username: 'warga.sambas' });
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ username: 'budi00' })),
      findByUsername: vi.fn().mockResolvedValue(null),
      updateProfile: vi.fn().mockResolvedValue(updated),
    } as unknown as UserRepository;

    const result = await new UpdateMyProfileUseCase(userRepo, regionRepo).execute(
      USER_ID,
      { username: 'warga.sambas' },
    );

    expect(userRepo.updateProfile).toHaveBeenCalledWith(USER_ID, {
      username: 'warga.sambas',
    });
    expect(result.username).toBe('warga.sambas');
  });

  it('username sama (current) → tidak tulis username', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ username: 'budi00' })),
      findByUsername: vi.fn(),
      updateProfile: vi.fn().mockResolvedValue(makeUser({ username: 'budi00' })),
    } as unknown as UserRepository;

    await new UpdateMyProfileUseCase(userRepo, regionRepo).execute(USER_ID, {
      username: 'budi00',
      displayName: 'Budi',
    });

    expect(userRepo.findByUsername).not.toHaveBeenCalled();
    expect(userRepo.updateProfile).toHaveBeenCalledWith(USER_ID, {
      displayName: 'Budi',
    });
  });

  it('username diambil orang lain → CONFLICT', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ username: 'budi00' })),
      findByUsername: vi.fn().mockResolvedValue(makeUser({ id: 'OTHER', username: 'warga.sambas' })),
      updateProfile: vi.fn(),
    } as unknown as UserRepository;

    await expect(
      new UpdateMyProfileUseCase(userRepo, regionRepo).execute(USER_ID, {
        username: 'warga.sambas',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(userRepo.updateProfile).not.toHaveBeenCalled();
  });

  it('username reserved → VALIDATION_ERROR', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ username: 'budi00' })),
      findByUsername: vi.fn(),
      updateProfile: vi.fn(),
    } as unknown as UserRepository;

    await expect(
      new UpdateMyProfileUseCase(userRepo, regionRepo).execute(USER_ID, {
        username: 'system',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(userRepo.updateProfile).not.toHaveBeenCalled();
  });

  it('checkUsernameAvailability: available / taken / current', async () => {
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ username: 'budi00' })),
      findByUsername: vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeUser({ id: 'OTHER', username: 'warga.sambas' })),
    } as unknown as UserRepository;
    const useCase = new UpdateMyProfileUseCase(userRepo, regionRepo);

    await expect(
      useCase.checkUsernameAvailability(USER_ID, 'warga.sambas'),
    ).resolves.toEqual({ username: 'warga.sambas', status: 'available' });

    await expect(
      useCase.checkUsernameAvailability(USER_ID, 'warga.sambas'),
    ).resolves.toEqual({ username: 'warga.sambas', status: 'taken' });

    await expect(
      useCase.checkUsernameAvailability(USER_ID, 'budi00'),
    ).resolves.toEqual({ username: 'budi00', status: 'current' });
  });

  it('cooldown belum selesai → USERNAME_CHANGE_TOO_SOON', async () => {
    const changedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const userRepo = {
      findById: vi.fn().mockResolvedValue(
        makeUser({ username: 'budi00', usernameChangedAt: changedAt }),
      ),
      findByUsername: vi.fn().mockResolvedValue(null),
      updateProfile: vi.fn(),
    } as unknown as UserRepository;
    const usernameChangeRepo = {
      findActiveHold: vi.fn().mockResolvedValue(null),
      applyUsernameChange: vi.fn(),
    };

    await expect(
      new UpdateMyProfileUseCase(
        userRepo,
        regionRepo,
        undefined,
        usernameChangeRepo as never,
      ).execute(USER_ID, { username: 'warga.sambas' }),
    ).rejects.toMatchObject({
      errorCode: 'USERNAME_CHANGE_TOO_SOON',
    });
    expect(usernameChangeRepo.applyUsernameChange).not.toHaveBeenCalled();
  });

  it('reclaim hold sendiri → boleh meski cooldown', async () => {
    const changedAt = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
    const updated = makeUser({
      username: 'budi00',
      usernameChangedAt: changedAt,
    });
    const userRepo = {
      findById: vi.fn().mockResolvedValue(
        makeUser({ username: 'warga.sambas', usernameChangedAt: changedAt }),
      ),
      findByUsername: vi.fn().mockResolvedValue(null),
      updateProfile: vi.fn().mockResolvedValue(updated),
    } as unknown as UserRepository;
    const usernameChangeRepo = {
      findActiveHold: vi.fn().mockResolvedValue({
        userId: USER_ID,
        holdUntil: new Date(Date.now() + 86400000),
      }),
      applyUsernameChange: vi.fn().mockResolvedValue(undefined),
    };

    const result = await new UpdateMyProfileUseCase(
      userRepo,
      regionRepo,
      undefined,
      usernameChangeRepo as never,
    ).execute(USER_ID, { username: 'budi00' });

    expect(usernameChangeRepo.applyUsernameChange).toHaveBeenCalledWith({
      userId: USER_ID,
      oldUsername: 'warga.sambas',
      newUsername: 'budi00',
      advanceCooldown: false,
    });
    expect(result.username).toBe('budi00');
  });

  it('ubah kapitalisasi saja → simpan casing baru dengan cooldown aktif', async () => {
    const updated = makeUser({ username: 'Budi00' });
    const userRepo = {
      findById: vi.fn().mockResolvedValue(makeUser({ username: 'budi00' })),
      findByUsername: vi.fn().mockResolvedValue(null),
      updateProfile: vi.fn().mockResolvedValue(updated),
    } as unknown as UserRepository;
    const usernameChangeRepo = {
      findActiveHold: vi.fn().mockResolvedValue(null),
      applyUsernameChange: vi.fn().mockResolvedValue(undefined),
    };

    const result = await new UpdateMyProfileUseCase(
      userRepo,
      regionRepo,
      undefined,
      usernameChangeRepo as never,
    ).execute(USER_ID, { username: 'Budi00' });

    expect(usernameChangeRepo.applyUsernameChange).toHaveBeenCalledWith({
      userId: USER_ID,
      oldUsername: 'budi00',
      newUsername: 'Budi00',
      advanceCooldown: true,
    });
    expect(result.username).toBe('Budi00');
  });

  it('ubah kapitalisasi saja saat cooldown belum selesai → USERNAME_CHANGE_TOO_SOON', async () => {
    const changedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const userRepo = {
      findById: vi.fn().mockResolvedValue(
        makeUser({ username: 'budi00', usernameChangedAt: changedAt }),
      ),
      findByUsername: vi.fn().mockResolvedValue(null),
      updateProfile: vi.fn(),
    } as unknown as UserRepository;
    const usernameChangeRepo = {
      findActiveHold: vi.fn().mockResolvedValue(null),
      applyUsernameChange: vi.fn(),
    };

    await expect(
      new UpdateMyProfileUseCase(
        userRepo,
        regionRepo,
        undefined,
        usernameChangeRepo as never,
      ).execute(USER_ID, { username: 'Budi00' }),
    ).rejects.toMatchObject({
      errorCode: 'USERNAME_CHANGE_TOO_SOON',
    });
    expect(usernameChangeRepo.applyUsernameChange).not.toHaveBeenCalled();
  });
});
