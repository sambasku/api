import type { HashtagSourceKind } from './hashtag-index.repository';

export interface HashtagTimelineAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface HashtagTimelineItem {
  useId: string;
  kind: HashtagSourceKind;
  id: string;
  createdAt: Date;
  author: HashtagTimelineAuthor;
}

export interface ListHashtagTimelineInput {
  tag: string;
  viewerId: string | null;
  limit: number;
  /** Keyset: createdAt + use id dari item terakhir halaman sebelumnya. */
  cursor: { createdAt: Date; useId: string } | null;
}

export interface HashtagTimelineRepository {
  /**
   * Satu query: uses + hashtag + author, filter tag aktif + block viewer
   * (+ mute Jinye untuk kind jinye). Urut created_at DESC, id DESC.
   */
  listTimeline(input: ListHashtagTimelineInput): Promise<HashtagTimelineItem[]>;
}
