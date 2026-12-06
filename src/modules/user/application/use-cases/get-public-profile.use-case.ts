import { NotFoundError } from '@/shared/errors/app-error';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { SponsorshipTier } from '@/modules/about/domain/entities/about.entity';
import type { PublicProfile } from '../../domain/entities/public-profile.entity';
import type { PublicUserRepository } from '../../domain/repositories/public-user.repository';

export type ActiveSponsorshipLookup = (userId: string) => Promise<{
  tier: SponsorshipTier;
} | null>;

export class GetPublicProfileUseCase {
  constructor(
    private readonly publicUserRepo: PublicUserRepository,
    private readonly findActiveSponsorship?: ActiveSponsorshipLookup,
  ) {}

  async execute(username: string): Promise<PublicProfile> {
    const user = await this.publicUserRepo.findPublicByUsername(username);
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'User tidak ditemukan');
    }

    const { leveling, ...stats } = await this.publicUserRepo.loadStats(user.id);
    const sponsorship = this.findActiveSponsorship
      ? await this.findActiveSponsorship(user.id)
      : null;

    return {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      bio: user.bio,
      speakerStatus: user.speakerStatus,
      roles: user.roles,
      role: user.role,
      isVerifier: isVerifierRole(user.roles),
      isSponsor: sponsorship != null,
      sponsorTier: sponsorship?.tier ?? null,
      displayedRoleBadge: user.displayedRoleBadge ?? null,
      joinedAt: user.joinedAt,
      avatarUrl: user.avatarUrl,
      activeBorderUrl: user.activeBorderUrl ?? null,
      activeBorderAssetKind: user.activeBorderAssetKind ?? null,
      stats,
      leveling,
    };
  }
}
