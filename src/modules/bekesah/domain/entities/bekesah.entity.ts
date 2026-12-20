export const BEKESAH_BODY_MAX = 4000;
export const BEKESAH_LABEL_MAX = 80;
export const BEKESAH_COMMENT_MAX = 500;
/** 10 create asli per jam. Repost (Slice C) tidak dihitung. */
export const BEKESAH_CREATE_QUOTA = 10;
/**
 * Fan-out notifikasi create dalam satu Worker invocation.
 * Pengikut `notify_bekesah` terbaru dulu. Sisanya tidak dikirimi di request ini.
 */
export const BEKESAH_NOTIFY_FANOUT_CAP = 20;
export const BEKESAH_CREATE_QUOTA_MS = 60 * 60 * 1000;

export type BekesahStatus = 'published' | 'deleted_by_author' | 'taken_down';

export interface BekesahCursor {
  createdAtMs: number;
  id: string;
}

export interface BekesahCard {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bodyMarkdown: string;
  status: BekesahStatus;
  lat: number | null;
  lng: number | null;
  locationLabel: string | null;
  commentCount: number;
  repostCount: number;
  reactionCount: number;
  /** null = post asli. Isi = repost polos (body kosong). */
  repostOfId: string | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export type BekesahCommentStatus = 'published' | 'deleted_by_author' | 'taken_down';

export interface BekesahComment {
  id: string;
  bekesahId: string;
  userId: string;
  body: string;
  status: BekesahCommentStatus;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface BekesahCommentCard {
  id: string;
  bekesahId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  body: string;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface BekesahRecord {
  id: string;
  userId: string;
  bodyMarkdown: string;
  status: BekesahStatus;
  repostOfId: string | null;
  lat: number | null;
  lng: number | null;
  locationLabel: string | null;
  commentCount: number;
  repostCount: number;
  reactionCount: number;
  createdAt: Date;
  updatedAt: Date | null;
}
