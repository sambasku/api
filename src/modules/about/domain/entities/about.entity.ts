import type {
  SponsorshipKind,
  SponsorshipTier,
} from '@/shared/database/drizzle/schema/sponsorships.schema';

export type { SponsorshipKind, SponsorshipTier };

export interface Sponsorship {
  id: string;
  userId: string | null;
  usahaId: string | null;
  kind: SponsorshipKind;
  name: string;
  description: string | null;
  logoUrl: string | null;
  url: string | null;
  username: string | null;
  tier: SponsorshipTier;
  since: string;
  endsOn: string | null;
  note: string;
  /** Avatar user JOIN (list publik/splash); null di path admin/mutasi. */
  avatarUrl: string | null;
  /** Cover usaha JOIN → wire `usaha_image_url`; null di path admin/mutasi. */
  usahaImageUrl: string | null;
  /** `users.display_name` JOIN; null di path admin/mutasi. */
  userDisplayName: string | null;
  /** `usahas.slug` JOIN; null di path admin/mutasi. */
  usahaSlug: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  deletedAt: Date | null;
}

export interface NewSponsorship {
  userId?: string | null;
  usahaId?: string | null;
  kind?: SponsorshipKind;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  url?: string | null;
  username?: string | null;
  tier?: SponsorshipTier;
  since: string;
  endsOn?: string | null;
  note?: string;
}

export interface UpdateSponsorship {
  name?: string;
  description?: string | null;
  logoUrl?: string | null;
  url?: string | null;
  username?: string | null;
  userId?: string | null;
  usahaId?: string | null;
  kind?: SponsorshipKind;
  tier?: SponsorshipTier;
  since?: string;
  endsOn?: string | null;
  note?: string;
}

export interface TeamMember {
  username: string;
  displayName: string;
  teamFullName: string | null;
  avatarUrl: string | null;
  teamAs: string | null;
  teamNote: string | null;
}

export interface ContributorListItem {
  id: string;
  username: string;
  displayName: string;
}

export interface VerifierListItem {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}
