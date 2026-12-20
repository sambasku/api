import { NotFoundError } from '@/shared/errors/app-error';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { SponsorshipTier } from '@/modules/about/domain/entities/about.entity';
import type { PublicProfile } from '../../domain/entities/public-profile.entity';
import type { PublicUserRepository } from '../../domain/repositories/public-user.repository';

export type ActiveSponsorshipLookup = (userId: string) => Promise<{
  tier: SponsorshipTier;
} | null>;

export type PublicFollowRelation = {
  isFollowing: boolean;
  followersCount: number;
  followingCount: number;
  notifyBekesah: boolean | null;
};

const EMPTY_FOLLOW_RELATION: PublicFollowRelation = {
  isFollowing: false,
  followersCount: 0,
  followingCount: 0,
  notifyBekesah: null,
};

export class GetPublicProfileUseCase {
  constructor(
    private readonly publicUserRepo: PublicUserRepository,
    private readonly findActiveSponsorship?: ActiveSponsorshipLookup,
    private readonly followRelation?: (
      viewerId: string | null,
      userId: string,
    ) => Promise<PublicFollowRelation>,
  ) {}

  async execute(username: string, viewerId?: string | null): Promise<PublicProfile> {
    const user = await this.publicUserRepo.findPublicByUsername(username);
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'User tidak ditemukan');
    }

    const [statsBundle, sponsorship, relation] = await Promise.all([
      this.publicUserRepo.loadStats(user.id),
      this.findActiveSponsorship
        ? this.findActiveSponsorship(user.id)
        : Promise.resolve(null),
      this.followRelation
        ? this.followRelation(viewerId ?? null, user.id)
        : Promise.resolve(EMPTY_FOLLOW_RELATION),
    ]);
    const { leveling, ...stats } = statsBundle;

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
      isFollowing: relation.isFollowing,
      followersCount: relation.followersCount,
      followingCount: relation.followingCount,
      notifyBekesah: relation.notifyBekesah,
    };
  }
}
