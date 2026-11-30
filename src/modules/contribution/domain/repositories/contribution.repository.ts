import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  Contribution,
  ContributionEntityType,
  ContributionReview,
  ContributionStatus,
  MySubmission,
  ReviewDecision,
  ReviewOutcome,
} from '../entities/contribution.entity';

export interface ContributionListFilter {
  status?: ContributionStatus;
  entityType?: string;
  action?: string;
  /** Batasi antrean ke kontribusi kata ini (entity word atau anaknya). */
  wordId?: string;
  /**
   * true = riwayat verifikasi milik viewerId (join contribution_reviews).
   * Jangan terima reviewer_id arbitrary dari client.
   */
  mine?: boolean;
  /** User yang request (auth). Dipakai untuk mine + filter reopened_by. */
  viewerId?: string;
  /** admin|root melihat semua reopened claim di antrean global. */
  viewerIsElevated?: boolean;
  /** true = sembunyikan kontribusi yang viewer ini sudah skip. */
  hideSkipped?: boolean;
  /** true = hanya kontribusi yang viewer ini sudah skip (mobile #259). */
  skippedOnly?: boolean;
  /**
   * true = acak isi halaman per viewer (mobile). Default false supaya console
   * verifikator tetap kronologis. Mode `mine` selalu kronologis.
   */
  randomize?: boolean;
  /**
   * false = jangan urut priority_tier (badge hasPending / probe ringan).
   * Default true untuk antrean pending #371.
   */
  prioritySort?: boolean;
  limit: number;
  /**
   * cursor-based (Section 13):
   * - mode antrean pending (!mine): base64url "<tier>:<id>" (ContributionQueueCursor)
   * - mode mine / non-pending: ULID id item terakhir halaman sebelumnya
   */
  cursor?: string;
}

export type ContributionPriorityTier = 0 | 1 | 2;

export interface ContributionQueueCursor {
  tier: ContributionPriorityTier;
  id: string;
}

const CONTRIBUTION_QUEUE_CURSOR_SEP = ':';

/** Encode keyset antrean tinjauan (tier, id) -> base64url. */
export function encodeContributionQueueCursor(c: ContributionQueueCursor): string {
  return Buffer.from(`${c.tier}${CONTRIBUTION_QUEUE_CURSOR_SEP}${c.id}`).toString('base64url');
}

/** Decode cursor antrean tinjauan. Lempar Error jika rusak. */
export function decodeContributionQueueCursor(s: string): ContributionQueueCursor {
  const raw = Buffer.from(s, 'base64url').toString();
  const sepIdx = raw.indexOf(CONTRIBUTION_QUEUE_CURSOR_SEP);
  if (sepIdx <= 0) throw new Error('INVALID_CURSOR_FORMAT');
  const tierNum = Number(raw.slice(0, sepIdx));
  const id = raw.slice(sepIdx + 1);
  if ((tierNum !== 0 && tierNum !== 1 && tierNum !== 2) || !id || id.length !== 26) {
    throw new Error('INVALID_CURSOR_FORMAT');
  }
  return { tier: tierNum, id };
}

export interface MyContributionListFilter {
  userId: string;
  status?: ContributionStatus;
  limit: number;
  cursor?: string;
}

// Patch koreksi untuk entity anak - replace semantics (field tak dikirim → null)
export interface PronunciationPatch {
  notation: string;
  value: string;
  dialectId: string | null;
  audioUrl: string | null;
  speakerName: string | null;
  notes: string | null;
}

export interface WordImagePatch {
  url: string;
  providerFileId: string;
  altText: string | null;
  isPrimary: boolean;
}

/** Koreksi metadata audio (bukan ganti file upload) */
export interface WordAudioPatch {
  speakerName: string | null;
  dialectId: string | null;
  isPrimary: boolean;
}

export interface ExamplePatch {
  sourceSentence: string;
  targetSentence: string | null;
  sourceType: string | null;
  notes: string | null;
}

/** Koreksi makna (17-api-usul-definisi) - terjemahan replace penuh. */
export interface MeaningPatch {
  wordClassId: string | null;
  definition: string;
  translations: { languageId: string; translationText: string; translationType: string }[];
}

export interface ReviewCommand {
  contributionId: string;
  decision: ReviewDecision;
  reviewerId: string;
  comment: string | null;
  /** hanya untuk decision 'correct' pada entity anak */
  childPatch?: {
    pronunciation?: PronunciationPatch;
    wordImage?: WordImagePatch;
    wordAudio?: WordAudioPatch;
    example?: ExamplePatch;
    meaning?: MeaningPatch;
  };
  /**
   * true = caller sudah klaim lewat withPendingLock - jangan claimPending lagi
   * (hemat 2 round-trip Turso di Workers).
   */
  alreadyClaimed?: boolean;
  /**
   * true = kata sudah published+verified oleh updateWithRelations dalam lock
   * yang sama. reviewWord skip re-publish penuh; tetap cek twin merge.
   */
  wordAlreadyLive?: boolean;
  /**
   * Foto pada usulan kata yang tidak boleh tayang. Setelah publish anak,
   * baris ini dikunci kembali ke rejected. Abaikan saat decision bukan approve.
   */
  rejectedImageIds?: string[];
}

// Koreksi entity anak TANPA publish (publish=false pada endpoint correct):
// patch diterapkan, is_corrected=true, tapi status tetap 'pending_review'
// dan tidak ada keputusan review (kontribusi tetap di antrean).
export interface ApplyChildCorrectionCommand {
entityType: 'pronunciation' | 'word_image' | 'word_audio' | 'example' | 'meaning';
  entityId: string;
  actorId: string;
  pronunciation?: PronunciationPatch;
  wordImage?: WordImagePatch;
  wordAudio?: WordAudioPatch;
  example?: ExamplePatch;
  meaning?: MeaningPatch;
}

/** Baris entity anak + referensi parent - untuk layar review & snapshot koreksi */
export interface ChildEntityWithParent {
  id: string;
  wordId: string;
  wordLemma: string | null;
  meaningId?: string;
  // field entity (payload polymorphic untuk UI review)
  data: Record<string, unknown>;
  status: string;
  isVerified: boolean;
  isCorrected: boolean;
}

export type { CursorPage };
export type { ContributionEntityType };

// Kontrak repository modul contribution. review() DIJAMIN satu transaksi:
// update entity + contributions.status + INSERT contribution_reviews.
// Klaim atomik: UPDATE contributions WHERE status='pending' (LibSQL/SQLite
// tidak punya SELECT FOR UPDATE). Yang kalah dapat 409, bukan 500.
// Koreksi kata memegang klaim yang sama lewat withPendingLock sebelum
// updateWithRelations, supaya dua tulis tidak saling menimpa.
export interface ContributionRepository {
  list(filter: ContributionListFilter): Promise<CursorPage<Contribution>>;
  /** Daftar kontribusi milik satu user (halaman Kontribusi Saya). */
  listMine(filter: MyContributionListFilter): Promise<CursorPage<MySubmission>>;
  findById(id: string): Promise<Contribution | null>;
  /** baris review terakhir untuk kontribsi (null kalau belum ada keputusan) */
  findReview(contributionId: string): Promise<ContributionReview | null>;
  /** Jejak review append-only (terbaru dulu). */
  listReviews(contributionId: string): Promise<ContributionReview[]>;
  findChildWithParent(
    entityType: 'pronunciation' | 'word_image' | 'word_audio' | 'example' | 'meaning',
    entityId: string,
  ): Promise<ChildEntityWithParent | null>;
  /**
   * Buka ulang keputusan: status→pending, set reopened_by, rollback entity.
   * Tidak menghapus baris contribution_reviews (append-only).
   */
  reopen(cmd: {
    contributionId: string;
    actorId: string;
  }): Promise<{ contributionId: string; entityType: ContributionEntityType; entityId: string; status: 'pending'; reopenedBy: string }>;
  review(cmd: ReviewCommand, tx?: unknown): Promise<ReviewOutcome>;
  /**
   * Buka transaksi, klaim baris masih pending, lalu jalankan kerja
   * (koreksi kata) pada transaksi yang sama. tx diteruskan ke review /
   * updateWithRelations. 404 jika id hilang, 409 jika bukan pending.
   */
  withPendingLock<T>(id: string, work: (tx: unknown) => Promise<T>): Promise<T>;
  /** koreksi entity anak tanpa publish (lihat ApplyChildCorrectionCommand) */
  applyChildCorrection(cmd: ApplyChildCorrectionCommand): Promise<void>;
  /**
   * Tutup usulan `pending` yang entitasnya sudah tayang dan terverifikasi.
   * `forceCloseWord` menutup baris kata walau words sudah di-soft-delete
   * (sumber merge). Anak hanya ikut bila published + is_verified.
   * Menulis contribution_reviews. Tidak mengirim inbox.
   */
  closePendingForLiveWord(cmd: {
    wordId: string;
    actorId: string;
    forceCloseWord?: boolean;
  }): Promise<ClosedLiveContribution[]>;
  /**
   * Unverify kata yang masih published: kontribusi kata `approved` kembali
   * `pending`. `rejected` dan `corrected` tidak disentuh.
   */
  reopenApprovedWordContributions(wordId: string): Promise<number>;
}

/** Baris kontribusi yang baru ditutup karena kata/anaknya sudah terverifikasi. */
export interface ClosedLiveContribution {
  id: string;
  userId: string;
  entityType: ContributionEntityType;
  entityId: string;
}
