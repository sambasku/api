import type { UsageLabel } from '@/shared/constants/usage-labels';
import type { ImageContentWarning } from '@/shared/constants/image-content-warnings';
import type { WordImageAttribution } from '@/shared/constants/word-image-attribution';

// Entitas domain - murni TypeScript, tidak tahu Drizzle/HTTP
// Section 22 (approval gate): pending_review/rejected hanya di-set sistem
export type WordStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'taken_down';

/** Alasan laporan / takedown entri. `other` dan `duplicate` wajib catatan. */
export const TAKEDOWN_REASON_CODES = [
  'not_sambas',
  'inaccurate',
  'duplicate',
  'inappropriate',
  'spam',
  'vulgar',
  'other',
] as const;
export type TakedownReasonCode = (typeof TAKEDOWN_REASON_CODES)[number];

/** Alasan laporan: takedown + laporan foto kekerasan + konten vulgar. */
export const WORD_REPORT_REASON_CODES = [
  ...TAKEDOWN_REASON_CODES,
  'violent_image',
  'vulgar',
] as const;
export type WordReportReasonCode = (typeof WORD_REPORT_REASON_CODES)[number];
export type WordType = 'word' | 'idiom' | 'peribahasa' | 'ungkapan';
/** Status publikasi konten anak (pronunciations/images/examples) - tanpa draft */
export type ChildStatus = 'pending_review' | 'published' | 'rejected';

export interface Word {
  id: string;
  languageId: string;
  lemma: string;
  /** true = koma di lemma literal, bukan multi-kata (tab Pemisahan). */
  lemmaAllowsComma: boolean;
  notes: string | null;
  wordType: WordType;
  usageLabels: UsageLabel[];
  status: WordStatus;
  isVerified: boolean;
  verifiedBy: string | null;
  verifiedAt: Date | null;
  isCorrected: boolean;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  takedownReasonCode: string | null;
  takedownNote: string | null;
  takenDownBy: string | null;
  takenDownAt: Date | null;
  /** Sesi impor yang menciptakan kata ini (null jika bukan dari impor). */
  importSessionId: string | null;
}

export interface WordSummary {
  id: string;
  lemma: string;
  languageId: string;
  languageCode: string;
  wordType: WordType;
  usageLabels: UsageLabel[];
  status: WordStatus;
  isVerified: boolean;
  /** terisi saat pencarian terjemahan (Indonesia→Sambas): teks yang cocok */
  matchedTranslation?: string;
  /** 11: terisi saat pencarian lemma cocok lewat variasi penulisan (formnya) */
  matchedVariant?: string;
  /**
   * PRD relasi-lemma: `related_group` = hasil perluasan kelompok makna
   * (bukan cocok langsung dengan query). Absen = cocok langsung.
   */
  matchType?: 'direct' | 'related_group';
  /** waktu perubahan terakhir (listing A-Z; sitemap web pakai ini sebagai lastmod). Null bila kolom kosong. */
  updatedAt?: Date | null;
  /**
   * Ringkas gloss daftar: `[n] makan,[v] santap` (kode kelas + terjemahan).
   * GET /words (A-Z) dan GET /words/search. Feed /latest memakai
   * `LatestWordSummary.sense` dengan semantik berbeda (satu baris definisi).
   */
  sense?: string | null;
}

/** Item feed beranda: kata published, urut waktu persetujuan. */
export interface LatestWordSummary extends WordSummary {
  /** COALESCE(verified_at, created_at) - waktu tayang/persetujuan. */
  approvedAt: Date;
  /** Definisi makna published pertama, atau terjemahan pertama bila definisi kosong. */
  sense: string | null;
}

export interface RelatedWordRef {
  wordId: string;
  lemma: string;
  relationType: string;
}

export interface WordVariantRef {
  id: string;
  form: string;
  variantType: string;
  affixType: string | null;
  affixValue: string | null;
  dialectId: string | null;
  notes: string | null;
}

export interface WordDetail extends Word {
  meanings: import('./meaning.entity').MeaningDetail[];
  categories: { id: string; name: string }[];
  pronunciations: {
    id: string;
    notation: string;
    value: string;
    dialectId: string | null;
    /** terisi saat includeAllStatuses (layar review); publik selalu published */
    status?: ChildStatus;
    /** selalu diisi agar klien bisa badge Menunggu pengecekan */
    isVerified?: boolean;
    isCorrected?: boolean;
  }[];
  images: {
    id: string;
    url: string;
    /** Provider storage / stock (imagekit staging, github, pexels, …) */
    provider: string;
    /** wajib dibawa form edit untuk round-trip PUT (full-replace images[]) */
    providerFileId: string;
    sha?: string | null;
    altText: string | null;
    isPrimary: boolean;
    /** Peringatan visual per foto (closed enum). */
    contentWarnings: ImageContentWarning[];
    /** Kredit foto stock; null untuk upload user / baris lama. */
    attribution?: WordImageAttribution | null;
    status?: ChildStatus;
    /** selalu diisi agar mapper publik bisa redact staging ImageKit */
    isVerified: boolean;
    isCorrected?: boolean;
    /** Asal foto (`jinye` = hasil promote foto Jinye). */
    sourceType?: string | null;
    sourceReference?: string | null;
  }[];
  /** Audio pelafalan lemma (example_id IS NULL). Multi-take. */
  audios: {
    id: string;
    url: string;
    dialectId: string | null;
    speakerName: string | null;
    durationMs: number | null;
    isPrimary: boolean;
    mimeType: string;
    status?: ChildStatus;
    /** selalu diisi agar klien bisa badge Menunggu pengecekan */
    isVerified: boolean;
    isCorrected?: boolean;
  }[];
  /** relasi keluar (mis. peribahasa → komponen; kata → sinonim/antonim) */
  relatedWords: RelatedWordRef[];
  /** relasi masuk (mis. komponen → "muncul dalam" peribahasa) - derived, tak disimpan */
  appearsIn: RelatedWordRef[];
  /** Cuplikan karya dengan tautan lemma aktif ke kata ini (derived). */
  appearsInKarya?: {
    karyaSlug: string;
    karyaTitle: string;
    excerptId: string;
    excerptKind: string;
    start: number;
    end: number;
    snippet: string;
  }[];
  /**
   * Edge mentah content_links (api#142 #6) - diisi children batch detail.
   * Dipakai ListRelatedContentUseCase supaya tidak execute listForEndpoint
   * ulang. Tidak di-wire ke response publik.
   */
  relatedContentEdges?: Array<{
    aKind: string;
    aId: string;
    bKind: string;
    bId: string;
  }>;
  /**
   * PRD relasi-lemma: kelompok makna published. Hanya berisi anggota LAIN
   * (kata ini sendiri tidak diulang). Array kosong = tidak ada kelompok.
   */
  meaningGroups: {
    groupId: string;
    name: string;
    description: string | null;
    members: { wordId: string; lemma: string; notes: string | null }[];
  }[];
  variants: WordVariantRef[];
  /** JOIN users pada words.verified_by; tetap ada meski user soft-deleted */
  verifier: { username: string; displayName: string; role: string } | null;
  /** JOIN users pada words.created_by; username untuk link, displayName untuk label */
  creator: { username: string; displayName: string; role: string } | null;
  /** Sitasi sumber data impor massal (word_import_sessions); null = bukan hasil impor. */
  importSource: {
    supportName: string | null;
    supportType: 'web' | 'book' | 'article' | 'other' | null;
    supportAddress: string | null;
    supportTitle: string | null;
    supportDesc: string | null;
  } | null;
}

export interface WordClassSummary {
  id: string;
  code: string;
  name: string;
  // Nama lain yang lebih dikenal user (Verba → "Kata Kerja")
  alias: string | null;
  description: string | null;
  parentId: string | null;
}
