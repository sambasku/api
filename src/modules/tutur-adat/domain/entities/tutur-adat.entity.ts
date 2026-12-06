import type {
  TuturAdatCommentStatus,
  TuturAdatContributionKind,
  TuturAdatContributionStatus,
  TuturAdatEntryStatus,
} from '@/shared/database/drizzle/schema/tutur-adat.schema';

export interface TuturAdatEntry {
  id: string;
  slug: string;
  title: string;
  bodyMd: string;
  bodyText: string;
  categoryId: string;
  categoryName: string | null;
  createdBy: string;
  authorUsername: string | null;
  authorDisplayName: string | null;
  authorAvatarUrl: string | null;
  authorDeletedAt: Date | null;
  /** Role tertinggi penulis (untuk `is_verifier` wire); null bila bukan staf. */
  authorRole: string | null;
  /** Tier sponsorship aktif penulis; null = bukan sponsor / penulis hilang. */
  sponsorTier: string | null;
  /** Preferensi lencana di nama; null jika penulis hilang / belum set. */
  displayedRoleBadge: string | null;
  status: TuturAdatEntryStatus;
  tags: string[];
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface TuturAdatCategory {
  id: string;
  name: string;
  status: string;
  sortOrder: number;
}

export interface TuturAdatTag {
  id: string;
  slug: string;
  name: string;
}

/** Payload usulan (versi lengkap yang diusulkan user/admin). */
export interface TuturAdatPayload {
  title: string;
  body_md: string;
  category_id: string;
  tags: string[];
}

export interface TuturAdatContribution {
  id: string;
  userId: string;
  username: string | null;
  displayName: string | null;
  kind: TuturAdatContributionKind;
  entryId: string | null;
  entrySlug: string | null;
  entryTitle: string | null;
  payload: TuturAdatPayload;
  baseUpdatedAt: Date | null;
  status: TuturAdatContributionStatus;
  resultEntryId: string | null;
  revisionNote: string | null;
  rejectReasonCode: string | null;
  rejectReasonText: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  reviewedAt: Date | null;
}

export interface TuturAdatComment {
  id: string;
  entryId: string;
  parentId: string | null;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  userRole: string | null;
  sponsorTier: string | null;
  displayedRoleBadge: string | null;
  authorDeletedAt: Date | null;
  body: string;
  imageUrl: string | null;
  status: TuturAdatCommentStatus;
  isEdited: boolean;
  createdAt: Date;
  updatedAt: Date | null;
  replies?: TuturAdatComment[];
}

/** Snapshot entri sebelum perubahan (admin riwayat). */
export interface TuturAdatEntryRevision {
  id: string;
  entryId: string;
  editorId: string;
  editorUsername: string | null;
  contributionId: string | null;
  title: string;
  bodyMd: string;
  categoryId: string;
  tags: string[];
  changeNote: string | null;
  createdAt: Date;
}
