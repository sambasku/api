import type { CommentAudio } from '@/modules/comment/domain/entities/comment.entity';
import type {
  JinyeCommentStatus,
  JinyeImageRow,
  JinyeStatus,
} from '@/shared/database/drizzle/schema/jinye.schema';
import type {
  JinyeLemmaLinkSource,
  JinyeLemmaLinkStatus,
} from '@/shared/database/drizzle/schema/jinye-lemma-links.schema';

export type JinyeImage = {
  url: string;
  providerFileId: string;
  publicUrl: string | null;
  contentWarnings: string[];
  /** Blob sha GitHub (hapus file); null untuk ImageKit lama. */
  sha?: string | null;
};

export type JinyeAudio = {
  url: string;
  mimeType: string;
  fileSize: number;
  durationMs: number | null;
  provider: string;
  providerFileId: string;
  sha: string | null;
};

/** Jawaban viewer pada satu Jinye tanya. Absen di wire bila count 0. */
export interface JinyeMyAnswer {
  count: number;
  verifiedCount: number;
  pendingCount: number;
  rejectedCount: number;
}

export interface Jinye {
  id: string;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  userRole: string | null;
  sponsorTier: string | null;
  displayedRoleBadge: string | null;
  body: string;
  bodyOriginal: string | null;
  canvasColor: string | null;
  textColor: string | null;
  images: JinyeImage[];
  audio: JinyeAudio | null;
  repostOfId: string | null;
  quoteBody: string | null;
  /** Lemma yang ditanyakan. Null = Jinye biasa. */
  askLemma?: string | null;
  askWordId?: string | null;
  status: JinyeStatus;
  publishedCommentCount: number;
  repostCount: number;
  createdAt: Date;
  updatedAt: Date | null;
  isEdited?: boolean;
}

export interface NewJinye {
  userId: string;
  body: string;
  bodyOriginal?: string | null;
  canvasColor?: string | null;
  textColor?: string | null;
  images: JinyeImage[];
  audio?: JinyeAudio | null;
  id?: string;
  repostOfId?: string | null;
  quoteBody?: string | null;
  askLemma?: string | null;
}

export interface JinyeRevision {
  id: string;
  jinyeId: string;
  editorId: string;
  body: string;
  createdAt: Date;
}

export interface JinyeListFilter {
  limit: number;
  cursor?: string;
  userId?: string;
  /**
   * Jinye published yang punya lemma link aktif ke kata ini
   * (status link: active | pending_correction).
   */
  wordId?: string;
  /** Default published-only for public feed. */
  status?: JinyeStatus | 'all';
  /** Exclude id (mis. pin sudah diambil terpisah). */
  excludeId?: string;
  /** Viewer login: sembunyikan author yang diblokir. */
  viewerId?: string | null;
}

export interface JinyeComment {
  id: string;
  jinyeId: string;
  parentId: string | null;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  userRole: string | null;
  sponsorTier: string | null;
  displayedRoleBadge: string | null;
  body: string;
  bodyOriginal: string | null;
  /** Slug katalog stickers; null = bukan komentar stiker. */
  stickerId: string | null;
  audio?: CommentAudio | null;
  images: JinyeImage[];
  status: JinyeCommentStatus;
  createdAt: Date;
  updatedAt: Date | null;
  /** true jika pernah disunting (EXISTS di jinye_comment_revisions). */
  isEdited?: boolean;
  replies?: JinyeComment[];
}

export interface JinyeCommentRevision {
  id: string;
  commentId: string;
  editorId: string;
  body: string;
  createdAt: Date;
}

export interface NewJinyeComment {
  jinyeId: string;
  parentId?: string | null;
  userId: string;
  body: string;
  bodyOriginal?: string | null;
  stickerId?: string | null;
  audio?: CommentAudio | null;
  images?: JinyeImage[];
}

export interface JinyeLemmaLink {
  id: string;
  jinyeId: string | null;
  commentId: string | null;
  start: number;
  end: number;
  wordId: string;
  lemma: string | null;
  status: JinyeLemmaLinkStatus;
  source: JinyeLemmaLinkSource;
  proposedWordId: string | null;
  proposedLemma: string | null;
  proposedBy: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface JinyePromoteExampleResult {
  exampleId: string;
  wordAudioId: string | null;
  status: string;
  isVerified: boolean;
}

export interface JinyePromoteImageResult {
  images: {
    id: string;
    url: string;
    status: string;
    isVerified: boolean;
  }[];
}

export interface JinyeCircleSlide {
  jinyeId: string;
  createdAt: Date;
  seen: boolean;
}

export interface JinyeCircleItem {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  jinyeId: string;
  createdAt: Date;
  thumbUrl: string | null;
  /** True bila semua slide di ring ini sudah dilihat. */
  seen: boolean;
  /** Lama ke baru. Paling baru 20. Kosong hanya bila tidak ada Jinye. */
  slides: JinyeCircleSlide[];
}

export interface JinyeCircleMe {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  jinyeId: string | null;
  createdAt: Date | null;
  thumbUrl: string | null;
  seen: boolean;
  slides: JinyeCircleSlide[];
}

export interface JinyeCirclePage {
  me: JinyeCircleMe | null;
  items: JinyeCircleItem[];
}

export interface JinyeViewer {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  seenAt: Date;
}

export function toJinyeImages(rows: JinyeImageRow[] | null | undefined): JinyeImage[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({
    url: r.url,
    providerFileId: r.provider_file_id,
    publicUrl: r.public_url ?? null,
    contentWarnings: Array.isArray(r.content_warnings) ? r.content_warnings : [],
    sha: r.sha ?? null,
  }));
}

export function toImageRows(images: JinyeImage[]): JinyeImageRow[] {
  return images.map((i) => ({
    url: i.url,
    provider_file_id: i.providerFileId,
    public_url: i.publicUrl,
    content_warnings: i.contentWarnings,
    sha: i.sha ?? null,
  }));
}
