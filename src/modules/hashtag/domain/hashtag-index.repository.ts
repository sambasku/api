/**
 * `source_kind` disimpan sebagai text (tanpa CHECK SQL). Union aplikasi
 * ini adalah wire kind sumber teks sosial yang di-index:
 * `jinye | chat | comment | pantun | pantun_reply | discussion |
 * discussion_reply | bekesah`.
 *
 * Selaras kind yang sudah dipakai permukaan pantun/diskusi
 * (`pantun`, `pantun_reply`, `discussion`, `discussion_reply`) plus
 * `jinye`, `chat`, `comment`, dan `bekesah`. Caller di luar union ini
 * adalah bug.
 */
export type HashtagSourceKind =
  | 'jinye'
  | 'chat'
  | 'comment'
  | 'pantun'
  | 'pantun_reply'
  | 'discussion'
  | 'discussion_reply'
  | 'bekesah';

export interface ReplaceHashtagUsesInput {
  sourceKind: HashtagSourceKind;
  sourceId: string;
  authorId: string;
  createdAt: Date;
  /** Sudah dinormalisasi parseHashtags: a-z, unik, urut kemunculan, max 30. */
  tags: string[];
  /**
   * Post baru (source belum punya uses). Menulis satu baris
   * `hashtag_quota_events`. Edit tidak menulis lagi.
   */
  recordQuota: boolean;
  /**
   * Waktu wall-clock untuk baris kuota. Jangan pakai `createdAt` konten
   * (post lama bisa lolos jendela jam geser).
   */
  quotaAt?: Date;
}

export interface ClearHashtagUsesInput {
  sourceKind: HashtagSourceKind;
  sourceId: string;
}

export interface HashtagIndexRepository {
  /** Upsert `hashtags` by tag, lalu ganti seluruh uses untuk source itu. */
  replace(input: ReplaceHashtagUsesInput): Promise<void>;
  /** Hapus uses untuk source. Baris `hashtags` tidak dihapus. */
  clear(input: ClearHashtagUsesInput): Promise<void>;
  /** Ada uses untuk source ini (edit, bukan post baru). */
  sourceHasUses(input: ClearHashtagUsesInput): Promise<boolean>;
  /**
   * Jumlah `hashtag_quota_events` milik author sejak `since`.
   * Clear uses tidak mengurangi angka ini.
   */
  countTaggedPostsSince(authorId: string, since: Date): Promise<number>;
  /** Subset `tags` yang sudah ada di tabel `hashtags`. */
  findExistingTags(tags: string[]): Promise<string[]>;
  /**
   * Tag dengan `created_by` = author dan `created_at` >= `since`.
   * Diisi sekali saat baris hashtag pertama kali di-insert.
   */
  countIntroducedTagsSince(authorId: string, since: Date): Promise<number>;
}
