import type {
  ChatMessage,
  ChatMessageKind,
  ChatMessageModerationSnapshot,
  ChatMessageRevision,
  ChatModerationSnapshotListItem,
} from '../entities/chat-message.entity';

export interface CreateChatMessageInput {
  id?: string;
  channel: string;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  kind: ChatMessageKind;
  body: string | null;
  stickerId: string | null;
  audioUrl?: string | null;
  /** Turso-only - untuk best-effort delete GitHub. */
  audioPath?: string | null;
  /** Turso-only - untuk best-effort delete GitHub. */
  audioSha?: string | null;
  durationMs?: number | null;
  replyToId: string | null;
  replySnippet: string | null;
  replyUsername: string | null;
}

export interface ListChatMessagesFilter {
  channel: string;
  limit: number;
  beforeCreatedAt?: Date;
  beforeId?: string;
  afterCreatedAt?: Date;
  afterId?: string;
  /** Viewer login: sembunyikan pesan author yang diblokir. */
  viewerId?: string | null;
}

export interface ListChatMessagesResult {
  items: ChatMessage[];
  hasMore: boolean;
  /** Hanya diisi saat listAround. */
  hasMoreNewer?: boolean;
}

export interface SearchChatMessagesFilter {
  channel: string;
  /** Sudah di-trim; min 2 di use case. */
  q: string;
  limit: number;
  beforeCreatedAt?: Date;
  beforeId?: string;
  viewerId?: string | null;
}

export interface ChatSearchHit {
  id: string;
  createdAt: Date;
  bodySnippet: string;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface SearchChatMessagesResult {
  items: ChatSearchHit[];
  hasMore: boolean;
}

export interface ListAroundChatMessagesFilter {
  channel: string;
  aroundId: string;
  /** Total jendela (sebelum + pusat + sesudah), 1-100. */
  limit: number;
  viewerId?: string | null;
}

export interface EditChatMessageInput {
  id: string;
  editorId: string;
  /** Body lama yang disimpan ke revisions. */
  previousBody: string;
  body: string;
}

export interface TombstoneChatMessageInput {
  id: string;
  deletedBy: string;
  reason?: string | null;
}

export interface ListChatModerationSnapshotsFilter {
  limit: number;
  /** Keyset: ambil salinan dengan id < beforeId (ULID, urut waktu). */
  beforeId?: string;
}

export interface ListChatModerationSnapshotsResult {
  items: ChatModerationSnapshotListItem[];
  hasMore: boolean;
}

export interface ChatRepository {
  create(input: CreateChatMessageInput): Promise<ChatMessage>;
  findById(id: string): Promise<ChatMessage | null>;
  list(filter: ListChatMessagesFilter): Promise<ListChatMessagesResult>;
  /** Jendela pesan di sekitar id (null jika id tidak ada / channel salah). */
  listAround(
    filter: ListAroundChatMessagesFilter,
  ): Promise<ListChatMessagesResult | null>;
  /** Cari teks (kind=text, tidak deleted); terbaru dulu. */
  search(filter: SearchChatMessagesFilter): Promise<SearchChatMessagesResult>;
  editText(input: EditChatMessageInput): Promise<ChatMessage | null>;
  tombstone(input: TombstoneChatMessageInput): Promise<ChatMessage | null>;
  listRevisions(messageId: string): Promise<ChatMessageRevision[]>;
  /** Ping terakhir (kind=system, body=PING!!!) di channel. */
  findLatestPing(channel: string): Promise<ChatMessage | null>;
  /** Salinan moderasi pesan terhapus (admin only). */
  findModerationSnapshot(
    messageId: string,
  ): Promise<ChatMessageModerationSnapshot | null>;
  /** Daftar salinan moderasi, terbaru dulu (admin only). */
  listModerationSnapshots(
    filter: ListChatModerationSnapshotsFilter,
  ): Promise<ListChatModerationSnapshotsResult>;
}
