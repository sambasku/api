import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from '@/shared/errors/app-error';
import type { SpeakerStatus, User } from '@/modules/auth/domain/entities/user.entity';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { AppSettingsRepository } from '@/modules/legal/domain/repositories/app-settings.repository';
import type { UserConsentRepository } from '@/modules/legal/domain/repositories/user-consent.repository';
import type { RegionRepository } from '@/modules/region/domain/repositories/region.repository';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { SponsorshipTier } from '@/modules/about/domain/entities/about.entity';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { UpdateMyProfileDto } from '../dto/update-my-profile.dto';
import type { PublicUserRepository } from '../../domain/repositories/public-user.repository';
import type { PublicProfileLeveling } from '../../domain/entities/public-profile.entity';
import { buildLeveling } from '@/modules/leveling/domain/leveling';
import type {
  UsernameChangeHistoryItem,
  UsernameChangeRepository,
} from '../../domain/repositories/username-change.repository';
import {
  USERNAME_CHANGE_COOLDOWN_DAYS,
  computeUsernameChangeAllowedAt,
} from '../utils/username-change-policy';
import {
  resolveUsernameAvailability,
  type UsernameAvailabilityResult,
} from '../utils/username-availability';
import type { ActiveSponsorshipLookup } from './get-public-profile.use-case';

export interface MyProfileResult {
  username: string;
  displayName: string;
  bio: string | null;
  speakerStatus: SpeakerStatus | null;
  regionId: string | null;
  villageId: string | null;
  avatarUrl: string | null;
  hasReadContributionGuide: boolean;
  /** True bila user belum menyetujui terms/privacy versi aktif. */
  requiresConsent: boolean;
  leveling: PublicProfileLeveling;
  notifyStreakReminder: boolean;
  notifyLevelUp: boolean;
  isVerifier: boolean;
  isSponsor: boolean;
  sponsorTier: SponsorshipTier | null;
  displayedRoleBadge: 'sponsor' | 'verifier' | 'mitra' | null;
  usernameChangedAt: Date | null;
  /** Null = boleh ganti username sekarang. */
  usernameChangeAllowedAt: Date | null;
  usernameChangeCooldownDays: number;
  phone: string | null;
}

function parseDisplayedRoleBadge(
  raw: string | null | undefined,
): 'sponsor' | 'verifier' | 'mitra' | null {
  if (raw === 'sponsor' || raw === 'verifier' || raw === 'mitra') return raw;
  return null;
}

function toMyProfile(
  user: User,
  requiresConsent: boolean,
  leveling: PublicProfileLeveling,
  sponsorship: { tier: SponsorshipTier } | null,
): MyProfileResult {
  const usernameChangedAt = user.usernameChangedAt ?? null;
  return {
    username: user.username,
    displayName: user.displayName,
    bio: user.bio,
    speakerStatus: user.speakerStatus,
    regionId: user.regionId,
    villageId: user.villageId,
    avatarUrl: user.avatarUrl,
    hasReadContributionGuide: user.readContributionGuideAt !== null,
    requiresConsent,
    leveling,
    notifyStreakReminder: user.notifyStreakReminder,
    notifyLevelUp: user.notifyLevelUp,
    isVerifier: isVerifierRole(user.roles),
    isSponsor: sponsorship != null,
    sponsorTier: sponsorship?.tier ?? null,
    displayedRoleBadge: parseDisplayedRoleBadge(user.displayedRoleBadge),
    usernameChangedAt,
    usernameChangeAllowedAt: computeUsernameChangeAllowedAt(usernameChangedAt),
    usernameChangeCooldownDays: USERNAME_CHANGE_COOLDOWN_DAYS,
    phone: user.phone,
  };
}

export class GetMyProfileUseCase {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly settingsRepo?: AppSettingsRepository,
    private readonly consentRepo?: UserConsentRepository,
    private readonly publicUserRepo?: PublicUserRepository,
    private readonly recordInbox?: RecordInboxNotificationUseCase,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly findActiveSponsorship?: ActiveSponsorshipLookup,
  ) {}

  async execute(userId: string): Promise<MyProfileResult> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Sesi tidak valid');
    }
    const requiresConsent = await this.computeRequiresConsent(userId);
    const leveling = this.publicUserRepo
      ? (await this.publicUserRepo.loadStats(userId)).leveling
      : buildLeveling({ points: 0, exploration: 0, accuracy: 0, depth: 0 });

    await this.maybeNotifyLevelUp(user, leveling);

    const refreshed =
      leveling.level > user.levelSeen
        ? ((await this.userRepo.findById(userId)) ?? user)
        : user;

    const sponsorship = this.findActiveSponsorship
      ? await this.findActiveSponsorship(userId)
      : null;
    return toMyProfile(refreshed, requiresConsent, leveling, sponsorship);
  }

  /**
   * Naik level: inbox + FCM sekali, lalu level_seen = level.
   * Gagal notif tidak menggagalkan GET /me.
   */
  private async maybeNotifyLevelUp(
    user: User,
    leveling: PublicProfileLeveling,
  ): Promise<void> {
    if (leveling.level <= user.levelSeen) return;

    try {
      if (user.notifyLevelUp && this.recordInbox && this.notifyUser) {
        const title = 'Level kamu naik';
        const body = `Kamu sekarang Level ${leveling.level}. Buka profil untuk lihat progressnya.`;
        await this.recordInbox.execute({
          userId: user.id,
          type: 'level_up',
          targetKind: 'level',
          targetId: String(leveling.level),
          title,
          body,
          actionKind: 'url',
          actionValue: '/profile',
        });
        await this.notifyUser.execute({
          userId: user.id,
          title,
          body,
          data: {
            type: 'level_up',
            level: String(leveling.level),
          },
        });
      }
      await this.userRepo.updateProfile(user.id, {
        levelSeen: leveling.level,
      });
    } catch (err) {
      console.error(
        `[level-up] gagal user=${user.id} level=${leveling.level}:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  /**
   * True bila versi consent terakhir user != versi aktif (atau belum ada
   * consent sama sekali). Legal belum dikonfigurasi = false (tidak bisa
   * minta persetujuan tanpa dokumen).
   */
  private async computeRequiresConsent(userId: string): Promise<boolean> {
    if (!this.settingsRepo || !this.consentRepo) return false;
    const active = await this.settingsRepo.getLegalActiveVersions();
    if (!active) return false;
    // 1 query untuk kedua tipe (bukan 2 subrequest terpisah).
    const latest = await this.consentRepo.findLatestByUserAll(userId);
    return (
      latest.terms?.documentVersion !== active.termsVersion ||
      latest.privacy?.documentVersion !== active.privacyVersion
    );
  }
}

/**
 * Validasi + resolve slug/ULID → ULID SoT.
 * Katalog lama bisa kirim slug; kolom users.region_id/village_id wajib ULID.
 */
async function resolveLocation(
  regionRepo: RegionRepository,
  regionId: string | null,
  villageId: string | null,
): Promise<{ regionId: string | null; villageId: string | null }> {
  if (villageId && !regionId) {
    throw new BadRequestError('VALIDATION_ERROR', 'Desa butuh kecamatan', [
      { field: 'village_id', message: 'Pilih kecamatan dulu' },
    ]);
  }

  const [region, village] = await Promise.all([
    regionId ? regionRepo.findByIdOrSlug(regionId) : Promise.resolve(null),
    villageId ? regionRepo.findByIdOrSlug(villageId) : Promise.resolve(null),
  ]);

  if (regionId && (!region || region.type !== 'kecamatan' || region.status !== 'published')) {
    throw new BadRequestError('VALIDATION_ERROR', 'Kecamatan tidak valid', [
      { field: 'region_id', message: 'Pilih kecamatan yang masih ada' },
    ]);
  }

  if (
    villageId &&
    (!village ||
      village.type !== 'desa' ||
      village.status !== 'published' ||
      !region ||
      village.parentId !== region.id)
  ) {
    throw new BadRequestError('VALIDATION_ERROR', 'Desa tidak valid', [
      { field: 'village_id', message: 'Pilih desa di kecamatan yang sama' },
    ]);
  }

  return {
    regionId: region?.id ?? null,
    villageId: village?.id ?? null,
  };
}

export class UpdateMyProfileUseCase {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly regionRepo: RegionRepository,
    private readonly publicUserRepo?: PublicUserRepository,
    private readonly usernameChangeRepo?: UsernameChangeRepository,
    private readonly findActiveSponsorship?: ActiveSponsorshipLookup,
  ) {}

  /** Prefill status username untuk UI editor (tanpa menulis DB). */
  async checkUsernameAvailability(
    userId: string,
    rawUsername: string,
  ): Promise<UsernameAvailabilityResult> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Sesi tidak valid');
    }
    return resolveUsernameAvailability({
      raw: rawUsername,
      currentUsername: user.username,
      currentUserId: user.id,
      findByUsername: (username) => this.userRepo.findByUsername(username),
      findActiveHold: this.usernameChangeRepo
        ? (username) => this.usernameChangeRepo!.findActiveHold(username)
        : undefined,
    });
  }

  async listUsernameHistory(
    userId: string,
  ): Promise<UsernameChangeHistoryItem[]> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Sesi tidak valid');
    }
    if (!this.usernameChangeRepo) return [];
    return this.usernameChangeRepo.listHistoryForUser(userId);
  }

  async execute(userId: string, dto: UpdateMyProfileDto): Promise<MyProfileResult> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Sesi tidak valid');
    }

    let nextUsername: string | undefined;
    let isReclaim = false;
    if (dto.username !== undefined) {
      const availability = await resolveUsernameAvailability({
        raw: dto.username,
        currentUsername: user.username,
        currentUserId: user.id,
        findByUsername: (username) => this.userRepo.findByUsername(username),
        findActiveHold: this.usernameChangeRepo
          ? (username) => this.usernameChangeRepo!.findActiveHold(username)
          : undefined,
      });
      if (availability.status === 'invalid' || availability.status === 'reserved') {
        throw new ValidationError([
          {
            field: 'username',
            message:
              availability.status === 'reserved'
                ? 'Username tidak bisa dipakai'
                : 'Username tidak valid. Pakai 6-30 karakter (huruf a-z/A-Z, angka, titik, underscore), tanpa titik/underscore beruntun.',
          },
        ]);
      }
      if (availability.status === 'taken') {
        throw new ConflictError('USERNAME_ALREADY_EXISTS', 'Nama sudah dipakai');
      }
      if (availability.status === 'available' || availability.status === 'reclaimable') {
        nextUsername = availability.username;
        isReclaim = availability.status === 'reclaimable';
      }
      // current = no-op
    }

    if (nextUsername !== undefined && !isReclaim) {
      const allowedAt = computeUsernameChangeAllowedAt(user.usernameChangedAt ?? null);
      if (allowedAt) {
        throw new ConflictError(
          'USERNAME_CHANGE_TOO_SOON',
          `Username baru bisa diganti lagi setelah ${USERNAME_CHANGE_COOLDOWN_DAYS} hari`,
          { next_allowed_at: allowedAt.toISOString() },
        );
      }
    }

    const touchesLocation = dto.regionId !== undefined || dto.villageId !== undefined;
    let resolvedRegionId: string | null | undefined;
    let resolvedVillageId: string | null | undefined;
    if (touchesLocation) {
      const regionId = dto.regionId !== undefined ? dto.regionId : user.regionId;
      const villageId = dto.villageId !== undefined ? dto.villageId : user.villageId;
      const resolved = await resolveLocation(this.regionRepo, regionId, villageId);
      // Selalu tulis ulang keduanya saat lokasi disentuh supaya slug lama
      // di DB ikut naik ke ULID, dan desa ikut null saat dikosongkan.
      resolvedRegionId = resolved.regionId;
      resolvedVillageId = resolved.villageId;
    }

    if (nextUsername !== undefined && this.usernameChangeRepo) {
      await this.usernameChangeRepo.applyUsernameChange({
        userId,
        oldUsername: user.username,
        newUsername: nextUsername,
        advanceCooldown: !isReclaim,
      });
    }

    const sponsorship = this.findActiveSponsorship
      ? await this.findActiveSponsorship(userId)
      : null;

    if (dto.displayedRoleBadge !== undefined && dto.displayedRoleBadge !== null) {
      if (dto.displayedRoleBadge === 'sponsor' && sponsorship == null) {
        throw new ValidationError([
          {
            field: 'displayed_role_badge',
            message: 'Kamu belum sponsor aktif. Pilih lencana lain atau kosongkan.',
          },
        ]);
      }
      if (dto.displayedRoleBadge === 'verifier' && !isVerifierRole(user.roles)) {
        throw new ValidationError([
          {
            field: 'displayed_role_badge',
            message: 'Kamu bukan verifikator. Pilih lencana lain atau kosongkan.',
          },
        ]);
      }
      if (dto.displayedRoleBadge === 'mitra') {
        throw new ValidationError([
          {
            field: 'displayed_role_badge',
            message: 'Lencana mitra belum tersedia.',
          },
        ]);
      }
    }

    const updated = await this.userRepo.updateProfile(userId, {
      // Username sudah ditulis di applyUsernameChange bila ada.
      ...(nextUsername !== undefined && !this.usernameChangeRepo
        ? { username: nextUsername }
        : {}),
      ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
      ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
      ...(dto.speakerStatus !== undefined
        ? { speakerStatus: dto.speakerStatus }
        : {}),
      ...(resolvedRegionId !== undefined ? { regionId: resolvedRegionId } : {}),
      ...(resolvedVillageId !== undefined ? { villageId: resolvedVillageId } : {}),
      ...(dto.hasReadContributionGuide === true && user.readContributionGuideAt === null
        ? { readContributionGuideAt: new Date() }
        : {}),
      ...(dto.notifyStreakReminder !== undefined
        ? { notifyStreakReminder: dto.notifyStreakReminder }
        : {}),
      ...(dto.notifyLevelUp !== undefined
        ? { notifyLevelUp: dto.notifyLevelUp }
        : {}),
      ...(dto.displayedRoleBadge !== undefined
        ? { displayedRoleBadge: dto.displayedRoleBadge }
        : {}),
    });

    const leveling = this.publicUserRepo
      ? (await this.publicUserRepo.loadStats(userId)).leveling
      : buildLeveling({ points: 0, exploration: 0, accuracy: 0, depth: 0 });
    return toMyProfile(updated, false, leveling, sponsorship);
  }
}
