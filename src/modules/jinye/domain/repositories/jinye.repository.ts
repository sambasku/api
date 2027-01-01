import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  Jinye,
  JinyeAudio,
  JinyeComment,
  JinyeCommentRevision,
  JinyeLemmaLink,
  JinyeListFilter,
  JinyeMyAnswer,
  JinyeRevision,
  NewJinye,
  NewJinyeComment,
} from '../entities/jinye.entity';

/** Cap snapshot revisi komen Jinye (sama lemma/event/artikel). */
export const JINYE_COMMENT_REVISION_CAP = 50;
import type {
  JinyeLemmaLinkSource,
  JinyeLemmaLinkStatus,
} from '@/shared/database/drizzle/schema/jinye-lemma-links.schema';

export interface JinyeRepository {
  create(input: NewJinye): Promise<Jinye>;
  findById(id: string): Promise<Jinye | null>;
  list(filter: JinyeListFilter): Promise<CursorPage<Jinye>>;
  /**
   * Create yang makan kuota 1 jam: original + quote.
   * Repost polos (repost_of_id set, quote_body null) tidak dihitung.
   */
  findLatestQuotaConsumingCreatedAtByUser(
    userId: string,
  ): Promise<Date | null>;
  /** @deprecated pakai findLatestQuotaConsumingCreatedAtByUser */
  findLatestCreatedAtByUser(userId: string): Promise<Date | null>;
  markDeletedByAuthor(id: string, actorId: string): Promise<boolean>;
  /** Admin: published → taken_down. */
  takedown(id: string, actorId: string): Promise<Jinye | null>;
  updateBody(input: {
    id: string;
    editorId: string;
    body: string;
    bodyOriginal: string | null;
  }): Promise<Jinye | null>;
  listRevisions(jinyeId: string): Promise<JinyeRevision[]>;
  /** Hanya tautan OP (comment_id IS NULL). */
  markLemmaLinksStale(jinyeId: string): Promise<number>;
  /** Tautan lemma pada satu komentar (untuk edit komentar di masa depan). */
  markCommentLemmaLinksStale(commentId: string): Promise<number>;
  findPlainRepostByUser(
    originalId: string,
    userId: string,
  ): Promise<Jinye | null>;
  adjustRepostCount(jinyeId: string, delta: number): Promise<void>;
  setAudio(input: { id: string; audio: JinyeAudio }): Promise<Jinye | null>;
  /** published ↔ archived. Owner check di use case. */
  setStatus(input: {
    id: string;
    userId: string;
    from: 'published' | 'archived';
    to: 'published' | 'archived';
  }): Promise<Jinye | null>;
  getPinnedJinyeId(userId: string): Promise<string | null>;
  setPinnedJinyeId(userId: string, jinyeId: string | null): Promise<void>;
  /** Lepas pin bila users.pinned_jinye_id = jinyeId. */
  clearPinnedIf(jinyeId: string): Promise<void>;

  createComment(input: NewJinyeComment): Promise<JinyeComment>;
  findCommentById(id: string): Promise<JinyeComment | null>;
  /** Semua published comments untuk satu Jinye (top-level + replies). */
  listCommentsByJinyeId(jinyeId: string, viewerId?: string | null): Promise<JinyeComment[]>;
  /** User unik yang pernah menulis komen published pada Jinye (notifikasi thread). */
  listDistinctCommenterUserIds(jinyeId: string): Promise<string[]>;
  updateCommentWithRevision(input: {
    commentId: string;
    editorId: string;
    body: string;
    bodyOriginal: string | null;
  }): Promise<JinyeComment | null>;
  /**
   * Verifikator sunting jawaban ask. Tidak mengunci ke penulis komentar.
   * Revisi mencatat editorId = verifikator.
   */
  updateAskAnswerCommentText?(input: {
    commentId: string;
    editorId: string;
    body: string;
    bodyOriginal: string | null;
  }): Promise<JinyeComment | null>;
  listCommentRevisions(commentId: string): Promise<JinyeCommentRevision[]>;
  markCommentDeletedByAuthor(id: string, actorId: string): Promise<boolean>;
  /** Admin: published → taken_down. */
  takedownComment(id: string, actorId: string): Promise<boolean>;
  incrementPublishedCommentCount(jinyeId: string, delta: number): Promise<void>;

  createLemmaLink(input: {
    jinyeId?: string | null;
    commentId?: string | null;
    start: number;
    end: number;
    wordId: string;
    source: JinyeLemmaLinkSource;
    status?: JinyeLemmaLinkStatus;
  }): Promise<JinyeLemmaLink>;
  findLemmaLinkById(id: string): Promise<JinyeLemmaLink | null>;
  listLemmaLinksByJinyeId(jinyeId: string): Promise<JinyeLemmaLink[]>;
  listActiveLemmaLinksForTarget(input: {
    jinyeId?: string | null;
    commentId?: string | null;
  }): Promise<JinyeLemmaLink[]>;
  updateLemmaLink(
    id: string,
    patch: {
      wordId?: string;
      status?: JinyeLemmaLinkStatus;
      source?: JinyeLemmaLinkSource;
      proposedWordId?: string | null;
      proposedBy?: string | null;
      reviewedBy?: string | null;
      reviewedAt?: Date | null;
    },
  ): Promise<JinyeLemmaLink | null>;
  deleteLemmaLink(id: string): Promise<boolean>;

  /**
   * Hapus viewers Jinye lama milik author saat Jinye baru dibuat
   * (viewers persist sampai Jinye baru, bukan TTL 24 jam).
   */
  purgeViewsForAuthorExcept(
    authorId: string,
    exceptJinyeId: string,
  ): Promise<number>;

  /** Jawaban viewer pada Jinye tanya. Null bila belum menjawab. */
  summarizeViewerAnswers?(input: {
    jinyeId: string;
    userId: string;
  }): Promise<JinyeMyAnswer | null>;

  countUserAskAnswers?(jinyeId: string, userId: string): Promise<number>;
  listPublishedMeaningDefinitions?(wordId: string): Promise<string[]>;
  listVerifiedMeaningDefinitions?(wordId: string): Promise<string[]>;
  findMeaningByDefinition?(
    wordId: string,
    definition: string,
  ): Promise<{ id: string; isVerified: boolean } | null>;
  republishRejectedWord?(wordId: string): Promise<void>;
  insertAskAnswer?(input: {
    jinyeId: string;
    commentId: string;
    userId: string;
    wordId: string;
    meaningId: string;
  }): Promise<void>;
  setAskWordId?(jinyeId: string, wordId: string): Promise<void>;
  rejectUnverifiedMeaning?(meaningId: string): Promise<void>;
  removeFreshComment?(commentId: string): Promise<void>;
  retireAskMeaningForComment?(commentId: string): Promise<void>;
  listAskAnswers?(jinyeId: string): Promise<
    {
      commentId: string;
      userId: string;
      username: string | null;
      displayName: string | null;
      body: string;
      wordId: string;
      meaningId: string;
      isVerified: boolean;
      status: string;
    }[]
  >;
  findAskMeaningForComment?(commentId: string): Promise<{
    jinyeId: string;
    meaningId: string;
    wordId: string;
    isVerified: boolean;
    status: string;
  } | null>;
  meaningHasVotes?(meaningId: string): Promise<boolean>;
  syncAskMeaningText?(meaningId: string, text: string): Promise<void>;
}
