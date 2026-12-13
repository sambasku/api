import type { PeriksaKataStats } from '../entities/periksa-kata-stats.entity';

// Target vote yang dikenal (08-api-upvote-downvote.md): entitas kamus +
// children-nya + komentar (09-api-comment.md) + balasan ruang diskusi
// (32-api-discussions.md) + pantun & balasannya (50-api-pantun.md).
/** Termasuk target komentar lama untuk baca histori; toggle publik menolak lewat zod (#457). */
export type VoteTargetType =
  | 'word'
  | 'meaning'
  | 'example'
  | 'pronunciation'
  | 'word_image'
  | 'comment'
  | 'discussion_reply'
  | 'discussion'
  | 'article'
  | 'article_comment'
  | 'jinye'
  | 'jinye_comment'
  | 'place_comment'
  | 'usaha_comment'
  | 'cuisine_comment'
  | 'event_comment'
  | 'karya_comment';

export interface VoteTarget {
  entityType: VoteTargetType;
  entityId: string;
}

export interface VoteCounts {
  upvotes: number;
  downvotes: number;
}

export interface ToggleVoteResult extends VoteCounts {
  /** State final user pada target: null = vote batal (toggle off) */
  myVote: 1 | -1 | null;
}

/**
 * Entity Vote dasar (schema tabel votes, 08-api-upvote-downvote.md).
 * Vote mati = hard delete (TIDAK ada deleted_at).
 */
export interface Vote {
  id: string;
  userId: string;
  entityType: VoteTargetType;
  entityId: string;
  value: 1 | -1;
  clientId: string | null;
  createdAt: Date;
  updatedAt: Date | null;
}

/** Item hasil join listAdmin votes + users (preview voter, tanpa password_hash). */
export interface AdminVoteListItem extends Vote {
  voterUsername: string;
  voterDisplayName: string | null;
  voterAvatarUrl: string | null;
  voterEmail: string;
  /** Label manusiawi target (body komentar / lemma / dst). Null jika target hilang. */
  targetPreview: string | null;
}

export interface AdminVoteCursor {
  createdAt: Date;
  id: string;
}

export interface AdminVoteListFilter {
  q?: string;
  entityType?: VoteTargetType;
  value?: 1 | -1;
  targetId?: string;
}

export interface AdminVoteListResult {
  items: AdminVoteListItem[];
  meta: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
  };
}

/** Voter pada makna milik satu kata (GET /admin/words/:wordId/voters). */
export interface WordVoterListItem {
  id: string;
  userId: string;
  voterUsername: string;
  voterDisplayName: string | null;
  voterAvatarUrl: string | null;
  voterEmail: string;
  meaningId: string;
  meaningPreview: string | null;
  value: 1 | -1;
  createdAt: Date;
}

/** Satu pemilih pada satu target. Tanpa email. Akun terhapus: username null. */
export interface TargetVoterListItem {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  value: 1 | -1;
  createdAt: Date;
}

export interface TargetVotersListResult {
  items: TargetVoterListItem[];
  meta: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
  };
}

export interface WordVotersListFilter {
  meaningId?: string;
  value?: 1 | -1;
}

export interface WordVotersListResult {
  items: WordVoterListItem[];
  meta: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
    /** Total up/down untuk scope kata (+ meaning_id bila difilter); tidak ikut filter value. */
    upvotes: number;
    downvotes: number;
  };
}

export interface AdminTopVoteTarget {
  entityType: VoteTargetType;
  entityId: string;
  upvotes: number;
  downvotes: number;
  net: number;
  targetPreview: string | null;
}

const ADMIN_CURSOR_SEP = ':';

/**
 * Encode compound cursor (created_at, id) ke base64url string.
 * Pure function (no framework) - aman re-export di domain.
 */
export function encodeAdminCursor(c: AdminVoteCursor): string {
  return Buffer.from(`${c.createdAt.toISOString()}${ADMIN_CURSOR_SEP}${c.id}`).toString('base64url');
}

/**
 * Decode cursor string ke AdminVoteCursor.
 * Domain TIDAK mengimport NotFoundError (lempar generic Error saja).
 * Presentation / Use Case layer yang wrap ke NotFoundError ber-code.
 *
 * ISO-8601 (`2026-09-25T16:27:10.000Z`) memuat `:`, jadi jangan
 * `split(':')[0]` - rejoin semua bagian kecuali id terakhir (pola
 * decodeVoteDeckCursor).
 */
export function decodeAdminCursor(s: string): AdminVoteCursor {
  const raw = Buffer.from(s, 'base64url').toString();
  const parts = raw.split(ADMIN_CURSOR_SEP);
  if (parts.length < 2) throw new Error('INVALID_CURSOR_FORMAT');
  const id = parts[parts.length - 1];
  const iso = parts.slice(0, -1).join(ADMIN_CURSOR_SEP);
  if (!iso || !id) throw new Error('INVALID_CURSOR_FORMAT');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error('INVALID_CURSOR_DATE');
  return { createdAt: d, id };
}

/** Ringkasan kata induk untuk baris riwayat vote. Null di item jika hilang. */
export interface VoteHistoryWord {
  id: string;
  lemma: string;
  wordType: string;
  isVerified: boolean;
}

export type VoteCommunityStatus = 'pending' | 'verified' | 'rejected';

export interface VoteHistoryItem {
  id: string;
  entityType: VoteTargetType;
  entityId: string;
  value: 1 | -1;
  /** votes.created_at - waktu pasang pertama, bukan ganti arah. */
  votedAt: Date;
  word: VoteHistoryWord | null;
  /**
   * Hasil komunitas untuk target makna (Periksa Kata). Null untuk target
   * non-makna atau makna induk hilang.
   */
  communityStatus: VoteCommunityStatus | null;
  /** Agregat komunitas untuk target (batch countMany). */
  upvotes: number;
  downvotes: number;
  /** Cuplikan makna (hanya target meaning). */
  definition: string | null;
  translation: string | null;
  contributorUsername: string | null;
  contributorDisplayName: string | null;
}

export interface VoteHistoryListOptions {
  limit: number;
  cursor?: string;
  targetType?: VoteTargetType;
  value?: 1 | -1;
  /** Filter hasil komunitas - hanya baris meaning. */
  communityStatus?: VoteCommunityStatus;
  /** Cari lemma kata induk (case-insensitive). */
  q?: string;
}

export interface VoteHistoryListResult {
  items: VoteHistoryItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

/** Kelas kata ringkas untuk chip kartu deck (kelas milik MAKNA). */
export interface VoteDeckWordClass {
  id: string;
  code: string;
  name: string;
  alias: string | null;
}

/** Item antrean deck vote per makna (34-api-vote-deck.md, 0101: 1 kartu = 1 makna). */
export interface VoteDeckMeaning {
  /** ID makna - target vote + kunci cursor. */
  id: string;
  wordId: string;
  lemma: string;
  languageId: string;
  languageCode: string;
  wordType: string;
  usageLabels: string[];
  status: string;
  isVerified: boolean;
  /** COALESCE(words.verified_at, words.created_at) */
  approvedAt: Date;
  /**
   * Definisi makna ini (`is_have_definition` true, bukan placeholder);
   * null bila belum diisi. Dikirim terpisah supaya kartu bisa menampilkan
   * terjemahan dan definisi sebagai dua baris.
   */
  definition: string | null;
  /** Terjemahan pertama makna ini (`translation_text` peringkat awal). */
  translation: string | null;
  /** `definition ?? translation` - kompat klien lama yang hanya baca `sense`. */
  sense: string | null;
  /** Posisi 1-based antar makna published kata ini - konteks "makna ke-N". */
  orderIndex: number;
  /** Jumlah makna published kata ini - konteks "dari M". */
  meaningCount: number;
  /** Kelas kata makna ini (bukan kata). null = belum diisi. */
  wordClass: VoteDeckWordClass | null;
  /** IPA tertulis pertama (published) milik kata; null = belum ada. */
  pronunciationValue: string | null;
  /** Ada audio lemma published (`word_audios.example_id` null). */
  hasAudio: boolean;
  upvotes: number;
  downvotes: number;
  /** upvotes + downvotes - kunci cursor + sort */
  totalVotes: number;
  /** Pembuat makna (`meanings.created_by`), null bila tidak ada / akun hilang. */
  contributorUsername: string | null;
  contributorDisplayName: string | null;
}

export interface VoteDeckCursor {
  totalVotes: number;
  approvedAt: Date;
  id: string;
}

export interface VoteDeckListOptions {
  limit: number;
  cursor?: VoteDeckCursor;
  /** true = acak isi halaman per user (deck mobile tidak seragam). */
  randomize?: boolean;
  /** Cari lemma / definisi (case-insensitive). */
  q?: string;
}

export interface VoteDeckListResult {
  items: VoteDeckMeaning[];
  nextCursor: string | null;
  hasMore: boolean;
}

const DECK_CURSOR_SEP = ':';

/** Encode keyset (totalVotes, approvedAt, id) → base64url. */
export function encodeVoteDeckCursor(c: VoteDeckCursor): string {
  return Buffer.from(
    `${c.totalVotes}${DECK_CURSOR_SEP}${c.approvedAt.toISOString()}${DECK_CURSOR_SEP}${c.id}`,
  ).toString('base64url');
}

/** Decode cursor deck. Lempar Error generik jika rusak (use case → ValidationError). */
export function decodeVoteDeckCursor(s: string): VoteDeckCursor {
  const raw = Buffer.from(s, 'base64url').toString();
  const parts = raw.split(DECK_CURSOR_SEP);
  if (parts.length < 3) throw new Error('INVALID_CURSOR_FORMAT');
  const totalVotes = Number(parts[0]);
  const id = parts[parts.length - 1];
  const iso = parts.slice(1, -1).join(DECK_CURSOR_SEP);
  if (!id || !Number.isFinite(totalVotes) || totalVotes < 0) throw new Error('INVALID_CURSOR_FORMAT');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error('INVALID_CURSOR_DATE');
  return { totalVotes, approvedAt: d, id };
}

export interface VoteRepository {
  /**
   * Cek target ada & belum soft-deleted (per tabel by PK). TIDAK memfilter
   * status - kata pending_review pun boleh di-vote by id (tidak berbahaya:
   * tidak pernah tampil publik).
   */
  targetExists(target: VoteTarget): Promise<boolean>;

  /**
   * Toggle SATU transaction: vote searah kedua kali = batal (baris dihapus
   * hard); baru / beda arah = upsert (ON CONFLICT DO UPDATE). Return state
   * final + counts segar. DIJAMIN atomik - use case tidak perlu tahu soal
   * transaction.
   */
  toggle(
    userId: string,
    target: VoteTarget,
    value: 1 | -1,
    clientId?: string | null,
  ): Promise<ToggleVoteResult>;

  /**
   * Counts batch - key map "entityType:entityId". Target tanpa vote TIDAK
   * ikut di map (use case melengkapi 0/0 - SQL tetap sederhana).
   */
  countMany(targets: VoteTarget[]): Promise<Map<string, VoteCounts>>;

  /** Vote milik user untuk target batch - hanya target yang dipilih user. */
  findUserVotes(userId: string, targets: VoteTarget[]): Promise<Map<string, 1 | -1>>;

  /**
   * Riwayat vote satu user, terbaru dulu (id DESC). Page dulu (LIMIT+1),
   * lalu resolve kata induk. Baris tetap ada walau kata hilang (`word` null).
   */
  listByUser(userId: string, opts: VoteHistoryListOptions): Promise<VoteHistoryListResult>;

  /**
   * Antrean MAKNA published yang user belum vote dan belum skip
   * (34-api-vote-deck.md; 0101: deck per makna, bukan per kata).
   * Urut total vote Asc, lalu approved_at Asc, id Asc. LIMIT+1 has_more.
   * Filter trust: makna + kata **sudah** `is_verified`.
   */
  listDeckMeanings(userId: string, opts: VoteDeckListOptions): Promise<VoteDeckListResult>;

  /**
   * Antrean Periksa Kata: makna published **belum** verified, user belum
   * vote/skip (docs/produk/periksa-kata.md). Shape sama VoteDeckMeaning.
   */
  listCheckDeckMeanings(userId: string, opts: VoteDeckListOptions): Promise<VoteDeckListResult>;

  /**
   * List vote admin cursor pagination compound (created_at, id) desc.
   * Join users (username, email) filter deleted_at users IS NULL.
   * ILIKE username/email untuk `q`. LIMIT+1 has_more detection.
   */
  listAdmin(
    filter: AdminVoteListFilter,
    limit: number,
    cursor: AdminVoteCursor | null,
  ): Promise<AdminVoteListResult>;

  /**
   * Daftar pemilih satu target (JOIN votes↔users), satu query.
   * Cursor = id vote (ULID, terbaru dulu). Target tanpa vote = items
   * kosong, bukan null. Akun terhapus tetap masuk via publicAccountName.
   */
  listVotersByTarget(
    target: VoteTarget,
    limit: number,
    cursor: string | null,
  ): Promise<TargetVotersListResult>;

  /**
   * Daftar voter makna milik satu kata (JOIN votes↔meanings↔users).
   * Null bila kata tidak ada / soft-deleted. Cursor compound (created_at, id).
   * Query list + agregat count - target ≤2 query/request.
   */
  listVotersByWordId(
    wordId: string,
    filter: WordVotersListFilter,
    limit: number,
    cursor: AdminVoteCursor | null,
  ): Promise<WordVotersListResult | null>;

  /**
   * Hard delete satu vote by PK. NotFoundError jika 0 rows.
   * Vote tidak punya soft delete (schema KEPUTUSAN semantic: baris hilang).
   */
  deleteById(id: string): Promise<void>;

  /**
   * Hard delete SEMUA vote untuk target (spam brigading recovery).
   * Return count baris yang dihapus (0 = target tidak punya vote).
   */
  resetTarget(target: VoteTarget): Promise<number>;

  /**
   * Hard delete SEMUA vote yang diatribusikan ke client_id (revoke third-party).
   * Return jumlah baris yang dihapus.
   */
  resetByClientId(clientId: string): Promise<number>;

  /**
   * Top target terurut skor bersih (net = sum(value)) desc.
   * GROUP BY (entity_type, entity_id). Filter entity_type exact match.
   */
  getTopTargets(entityType: VoteTargetType, limit: number): Promise<AdminTopVoteTarget[]>;

  /**
   * Resolve kata induk + pemilik untuk notifikasi vote.
   * Null bila target discussion*, tidak punya word, atau kata hilang.
   */
  resolveWordOwnerForVoteTarget(target: VoteTarget): Promise<{
    wordId: string;
    lemma: string;
    ownerUserId: string | null;
  } | null>;

  /**
   * Compat mobile ≤ v0.4.0 (52-api-mobile-v040-vote-compat): id boleh meaning
   * published ATAU word id. Word → makna published pertama (order_index, id).
   * Null bila tidak resolve.
   */
  resolveLegacyWordVoteTarget(id: string): Promise<{
    meaningId: string;
    wordId: string;
  } | null>;

  /** Agregat admin Periksa Kata: snapshot + tren harian + terbaru (≤3 query). */
  getPeriksaKataStats(
    days: number,
    now: Date,
  ): Promise<Omit<PeriksaKataStats, 'days' | 'thresholds'>>;
}
