export const EXPLORATION_GROUP_EVENT_KEY = 'exploration_proposal_submitted';
export const LEMMA_MERGE_GROUP_EVENT_KEY = 'lemma_merge_submitted';
export const VERIFIER_APPLICATION_GROUP_EVENT_KEY = 'verifier_application_submitted';
export const COMMENT_MEDIA_GROUP_EVENT_KEY = 'comment_media_published';
export const EXPLORE_PHOTO_GROUP_EVENT_KEY = 'explore_photo_added';
export const CHAT_PING_GROUP_EVENT_KEY = 'chat_ping';
export const BUG_REPORT_GROUP_EVENT_KEY = 'bug_report_submitted';
export const UGC_REPORT_GROUP_EVENT_KEY = 'ugc_report_submitted';
export const USAHA_CLAIM_GROUP_EVENT_KEY = 'usaha_claim_submitted';
export const KREATOR_CLAIM_GROUP_EVENT_KEY = 'kreator_claim_submitted';
export const WORD_SUGGESTION_GROUP_EVENT_KEY = 'word_suggestion_submitted';
export const COMMUNITY_PROPOSAL_GROUP_EVENT_KEY = 'community_proposal_submitted';

export interface ExplorationGroupNotice {
  /** Label jenis di pesan grup, mis. "Usaha" atau "Wisata (perbaikan)". */
  jenis: string;
  name: string;
  userId: string;
  /** true saat usulan dikirim ulang dari status revisi. */
  resubmit?: boolean;
  /** Judul baris pertama opsional (default: "Usulan baru masuk." / "Usulan dikirim ulang."). */
  heading?: string;
  /** Label baris jenis (default: "Jenis"); laporan pakai "Kategori". */
  jenisLabel?: string;
  /** Log `wa_message_logs.event_key` (default: exploration_proposal_submitted). */
  eventKey?: string;
  /**
   * Teks siap kirim. Bila terisi, format "Jenis/Nama/Dari" dilewati
   * (footer env non-prod tetap ditambahkan). Contoh: ping chat.
   */
  text?: string;
}

/** Kirim kabar usulan eksplorasi ke grup WhatsApp. Gagal kirim tidak melempar. */
export interface ExplorationGroupNotifier {
  notify(notice: ExplorationGroupNotice): Promise<void>;
}

/** Footer italic WA untuk env non-prod: _Dikirim dari Staging._ */
export function appendGroupEnvTag(body: string, envTag?: string | null): string {
  const tag = envTag?.trim();
  return tag ? `${body}\n\n_Dikirim dari ${tag}._` : body;
}

const NAME_MAX = 80;

export function formatExplorationGroupMessage(input: {
  jenis: string;
  name: string;
  from: string;
  resubmit?: boolean;
  heading?: string;
  jenisLabel?: string;
  /** Nama env non-prod, mis. `Staging`. Footer italic WA: _Dikirim dari Staging._ */
  envTag?: string | null;
}): string {
  const head =
    input.heading?.trim() ||
    (input.resubmit ? "Usulan dikirim ulang." : "Usulan baru masuk.");
  // Teks bebas dari user: potong supaya pesan grup tetap ringkas.
  const trimmed = input.name.trim();
  const name =
    (trimmed.length > NAME_MAX ? `${trimmed.slice(0, NAME_MAX)}...` : trimmed) ||
    "tanpa nama";
  // name "-" = tidak ada nama (mis. laporan): baris Nama dilewati.
  const nameLine = trimmed === "-" ? "" : `\nNama: ${name}`;
  const body = `${head}\n${input.jenisLabel?.trim() || "Jenis"}: ${input.jenis}${nameLine}\nDari: ${input.from}`;
  return appendGroupEnvTag(body, input.envTag);
}
