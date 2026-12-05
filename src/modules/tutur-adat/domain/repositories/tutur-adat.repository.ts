import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  TuturAdatCategory,
  TuturAdatComment,
  TuturAdatContribution,
  TuturAdatEntry,
  TuturAdatEntryRevision,
  TuturAdatPayload,
  TuturAdatTag,
} from '../entities/tutur-adat.entity';

export interface TuturAdatEntryListFilter {
  status?: 'published';
  categoryId?: string;
  /** Slug tag (multi, OR). */
  tags?: string[];
  q?: string;
  cursor?: string;
  limit: number;
}

export interface TuturAdatCommentListFilter {
  status?: 'published';
  cursor?: string;
  limit: number;
  /** Viewer login: sembunyikan author yang diblokir. */
  viewerId?: string | null;
}

export interface ContributionListFilter {
  userId?: string;
  status?: 'pending' | 'needs_revision' | 'approved' | 'rejected';
  cursor?: string;
  limit: number;
}

export interface NewTuturAdatEntryInput {
  slug: string;
  title: string;
  bodyMd: string;
  bodyText: string;
  categoryId: string;
  tags: string[];
  createdBy: string;
  status: 'draft' | 'published';
}

export interface UpdateTuturAdatEntryInput {
  title?: string;
  bodyMd?: string;
  bodyText?: string;
  categoryId?: string;
  tags?: string[];
  status?: 'draft' | 'published' | 'archived';
}

export interface NewTuturAdatCommentInput {
  entryId: string;
  parentId?: string | null;
  userId: string;
  /** Body pasca-blocklist. */
  body: string;
  /** Body asli; null = tidak disensor. */
  bodyOriginal: string | null;
  imageUrl?: string | null;
}

export interface NewTuturAdatContributionInput {
  userId: string;
  kind: 'new' | 'edit';
  entryId: string | null;
  payload: TuturAdatPayload;
  baseUpdatedAt: Date | null;
}

export interface NewTuturAdatRevisionInput {
  entryId: string;
  editorId: string;
  contributionId: string | null;
  previous: {
    title: string;
    bodyMd: string;
    categoryId: string;
    tags: string[];
  };
  changeNote: string | null;
}

export interface TuturAdatRepository {
  // --- entri ---
  create(input: NewTuturAdatEntryInput): Promise<TuturAdatEntry>;
  findById(id: string): Promise<TuturAdatEntry | null>;
  findBySlug(slug: string): Promise<TuturAdatEntry | null>;
  /** Slug yang sudah ada di antara kandidat (1 query IN, anti N+1 uniqueSlug). */
  findExistingSlugs(slugs: string[]): Promise<Set<string>>;
  list(filter: TuturAdatEntryListFilter): Promise<CursorPage<TuturAdatEntry>>;
  update(
    id: string,
    patch: UpdateTuturAdatEntryInput,
  ): Promise<TuturAdatEntry | null>;
  /**
   * Update + snapshot revisi (previous) dalam SATU transaksi - cap 50.
   * Dipakai admin edit langsung dan approve usulan edit.
   */
  updateWithRevision(input: {
    id: string;
    patch: UpdateTuturAdatEntryInput;
    revision: NewTuturAdatRevisionInput;
  }): Promise<TuturAdatEntry | null>;
  setStatus(
    id: string,
    status: 'draft' | 'published' | 'archived',
    actorId: string,
  ): Promise<TuturAdatEntry | null>;
  markDeleted(id: string, actorId: string): Promise<boolean>;
  searchPublished(q: string, limit: number): Promise<TuturAdatEntry[]>;
  listCategories(): Promise<TuturAdatCategory[]>;
  listTags(q: string | undefined, limit: number): Promise<TuturAdatTag[]>;
  /** Resolve nama tag -> tag existing (by slug), buat yang belum ada. */
  ensureTags(slugs: string[]): Promise<Map<string, TuturAdatTag>>;
  setEntryTags(entryId: string, tagIds: string[]): Promise<void>;

  // --- revisi entri ---
  listRevisions(entryId: string): Promise<TuturAdatEntryRevision[]>;
  findRevision(
    entryId: string,
    revisionId: string,
  ): Promise<TuturAdatEntryRevision | null>;

  // --- komentar ---
  createComment(input: NewTuturAdatCommentInput): Promise<TuturAdatComment>;
  findCommentById(id: string): Promise<TuturAdatComment | null>;
  listComments(
    entryId: string,
    filter: TuturAdatCommentListFilter,
  ): Promise<CursorPage<TuturAdatComment>>;
  updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
  }): Promise<TuturAdatComment | null>;
  markCommentDeletedByAuthor(id: string, actorId: string): Promise<boolean>;
  takedownComment(id: string, actorId: string): Promise<boolean>;
  commentTargetExists(id: string): Promise<boolean>;
  entryTargetExists(id: string): Promise<boolean>;

  // --- claps ---
  getUserClapCount(userId: string, entryId: string): Promise<number>;
  sumClapTotal(entryId: string): Promise<number>;
  /**
   * Set jumlah clap user (0..50). `0` = hard-delete baris.
   * Mengembalikan total entri setelah tulis.
   */
  setClapCount(
    userId: string,
    entryId: string,
    count: number,
  ): Promise<{ myCount: number; clapTotal: number }>;

  // --- kontribusi ---
  createContribution(
    input: NewTuturAdatContributionInput,
  ): Promise<TuturAdatContribution>;
  findContributionById(id: string): Promise<TuturAdatContribution | null>;
  listContributions(
    filter: ContributionListFilter,
  ): Promise<CursorPage<TuturAdatContribution>>;
  setContributionStatus(input: {
    id: string;
    status: 'pending' | 'needs_revision' | 'approved' | 'rejected';
    revisionNote?: string | null;
    rejectReasonCode?: string | null;
    rejectReasonText?: string | null;
    resultEntryId?: string | null;
  }): Promise<TuturAdatContribution | null>;
  updateContributionPayload(input: {
    id: string;
    payload: TuturAdatPayload;
    /** true bila dari needs_revision: status balik pending + bersihkan catatan. */
    resetToPending: boolean;
  }): Promise<TuturAdatContribution | null>;
  clearActiveEdit(entryId: string, userId: string): Promise<void>;
  hasActiveEditByOthers(entryId: string, userId: string): Promise<boolean>;
}
