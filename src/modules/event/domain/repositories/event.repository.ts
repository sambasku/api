import type {
  NewEntityCommentAudioInput,
  NewEntityCommentImageInput,
} from '@/shared/comment/entity-comment-media';
import type {
EventCategoryRef,
EventComment,
EventImage,
EventImageAttribution,
EventListItem,
EventPlaceRef,
EventSourceType,
EventStatus,
EventVillageRef,
} from "../entities/event.entity";
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';

export interface NewEventCommentInput {
  eventId: string;
  parentId?: string | null;
  userId: string;
  body: string;
  bodyOriginal: string | null;
  stickerId?: string | null;
  image?: NewEntityCommentImageInput | null;
  audio?: NewEntityCommentAudioInput | null;
}

export interface EventCommentListFilter {
  status?: 'published';
  cursor?: string;
  limit: number;

  /** Viewer login: sembunyikan author yang diblokir. */
  viewerId?: string | null;
}

export interface CreateEventInput {
  id?: string;
  slug: string;
  name: string;
  description: string;
  categoryId: string;
  startsAt: Date | null;
  endsAt: Date | null;
  locationText: string;
  lat?: number | null;
  lng?: number | null;
  mapsUrl?: string | null;
  posterUrls?: string[];
  organizer?: string | null;
  sourceUrl?: string | null;
  sourceType?: EventSourceType | null;
  sourceAttribution?: string | null;
  regionId?: string | null;
  villageId?: string | null;
  placeIds?: string[];
  authorId?: string | null;
  status?: EventStatus;
}

export interface UpdateEventInput {
  id: string;
  slug?: string;
  name?: string;
  description?: string;
  categoryId?: string;
  startsAt?: Date | null;
  endsAt?: Date | null;
  locationText?: string;
  lat?: number | null;
  lng?: number | null;
  mapsUrl?: string | null;
  posterUrls?: string[];
  organizer?: string | null;
  sourceUrl?: string | null;
  sourceType?: EventSourceType | null;
  sourceAttribution?: string | null;
  regionId?: string | null;
  villageId?: string | null;
  placeIds?: string[];
  status?: EventStatus;
  /** Set/clear pembatalan (non-null timestamp = dibatalkan). */
  cancelled?: boolean;
}

export interface ListEventsInput {
  limit: number;
  before?: string;
  categoryId?: string;
  villageId?: string;
  /** Filter kecamatan (ULID atau slug): acara di kecamatan itu + desanya. */
  regionId?: string;
  placeId?: string;
  q?: string;
  status?: EventStatus;
  /** true = hanya published + tidak dihapus (API publik). */
  publicOnly?: boolean;
  /** Filter pelaksanaan read-time: hanya yang belum selesai. */
  notEnded?: boolean;
  /** Urutan by created_at: asc = paling lama dulu; desc = terbaru dulu. */
  order?: "asc" | "desc";
  /**
   * Window overlap (wajib berpasangan): acara yang
   * `starts_at < overlapsTo AND ends_at >= overlapsFrom`.
   * Saat diisi, list diurutkan by `starts_at ASC` (bukan `created_at`).
   */
  overlapsFrom?: Date;
  overlapsTo?: Date;
}

export interface ListEventsResult {
  items: EventListItem[];
  nextCursor: string | null;
}

export interface EventRepository {
  create(input: CreateEventInput): Promise<EventListItem>;
  update(input: UpdateEventInput): Promise<EventListItem | null>;
  softDelete(id: string): Promise<boolean>;
  findById(id: string): Promise<EventListItem | null>;
  findBySlug(slug: string, opts?: { publicOnly?: boolean }): Promise<EventListItem | null>;
  list(input: ListEventsInput): Promise<ListEventsResult>;
  /** Ganti daftar tempat wisata terkait (replace-set, satu transaksi). */
  setPlaces(eventId: string, placeIds: string[]): Promise<void>;
  /** Id-nama tempat wisata untuk event (JOIN). */
  placesOf(eventId: string): Promise<EventPlaceRef[]>;
  /** Ref kategori + desa untuk display (dipakai serializer). */
  categoryRef(categoryId: string): Promise<EventCategoryRef | null>;
  villageRef(villageId: string): Promise<EventVillageRef | null>;
  /**
   * Katalog kategori acara. `publicOnly` = hanya status published.
   * Satu query - dipakai form select di console + filter web.
   */
  listCategories(publicOnly: boolean): Promise<EventCategoryRef[]>;
  /**
   * Validasi batch tempat wisata: kembalikan id yang valid (published).
   * Satu query IN - JANGAN loop await per id (rule subrequest).
   */
  validPlaceIds(placeIds: string[]): Promise<Set<string>>;
  /**
   * Slug yang sudah dipakai di antara kandidat (1 query IN).
   * Dipakai untuk generate slug unik tanpa loop query.
   */
  existingSlugs(slugs: string[]): Promise<Set<string>>;

  // --- komentar ---
  createComment(input: NewEventCommentInput): Promise<EventComment>;
  findCommentById(id: string): Promise<EventComment | null>;
  listComments(eventId: string, filter: EventCommentListFilter): Promise<CursorPage<EventComment>>;
  updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
  }): Promise<EventComment | null>;
  markCommentDeletedByAuthor(id: string, actorId: string): Promise<boolean>;
  takedownComment(id: string, actorId: string): Promise<boolean>;
  listCommentRevisions?(commentId: string): Promise<Array<{ editorId: string; body: string; createdAt: Date }>>;
  /** Cek event masih published (dipakai use case sebelum create comment). */
  eventTargetExists(id: string): Promise<boolean>;

  // --- galeri foto acara ---
  /** Halaman foto (offset-based, hidden_at IS NULL). */
  listImages(
    eventId: string,
    offset: number,
    limit: number,
  ): Promise<{ items: EventImage[]; total: number }>;
  /** Append foto (batch). `attributionJson` diisi service. */
  appendImages(
    eventId: string,
    images: { url: string; attribution: EventImageAttribution | null }[],
  ): Promise<void>;
  /** Jumlah unggahan user untuk event ini sejak `since` (rate limit). */
  countUploadsSince(
    eventId: string,
    authorId: string,
    since: Date,
  ): Promise<number>;
  /** Soft-hide foto (takedown admin). Null = tidak ada. */
  hideImage(eventId: string, imageId: string): Promise<{ url: string } | null>;
}
