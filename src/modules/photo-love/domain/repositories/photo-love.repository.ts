import type { PhotoCommentKind } from '@/modules/photo-comment/domain/entities/photo-comment.entity';

export interface PhotoLove {
  id: string;
  userId: string;
  photoKind: PhotoCommentKind;
  photoRef: string;
  createdAt: Date;
}

export interface PhotoLoveRepository {
  /** Insert; return baris baru. Unique bentrok = return existing (idempotent). */
  putLove(input: {
    userId: string;
    photoKind: PhotoCommentKind;
    photoRef: string;
  }): Promise<{ love: PhotoLove; created: boolean }>;

  /** Hard delete; true bila baris terhapus. */
  deleteLove(
    userId: string,
    photoKind: PhotoCommentKind,
    photoRef: string,
  ): Promise<boolean>;

  hasLove(
    userId: string,
    photoKind: PhotoCommentKind,
    photoRef: string,
  ): Promise<boolean>;

  countByPhoto(photoKind: PhotoCommentKind, photoRef: string): Promise<number>;

  /** Satu query: jumlah love per ref. */
  countByPhotos(
    photoKind: PhotoCommentKind,
    refs: string[],
  ): Promise<Record<string, number>>;

  /** Satu query: subset refs yang di-love user. */
  listLovedRefs(
    userId: string,
    photoKind: PhotoCommentKind,
    refs: string[],
  ): Promise<Set<string>>;
}
