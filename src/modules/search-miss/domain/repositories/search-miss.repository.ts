import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type { SearchMiss, SearchMissDirection } from '../entities/search-miss.entity';

export interface SearchMissListFilter {
  /** public = hanya yang belum terjawab + visible; admin = semua + cursor */
  scope: 'public' | 'admin';
  direction?: SearchMissDirection;
  /** admin only - filter status terjawab (kolom denorm is_fulfilled) */
  fulfilled?: boolean;
  /** admin only - filter gate tayang (14-api) */
  visible?: boolean;
  /**
   * admin only - exclude miss yang pernah di-skip user ini (panel kartu #88).
   * Skip bersifat per-user: tidak menyembunyikan miss dari verifikator lain.
   */
  skipByUserId?: string;
  limit: number;
  cursor?: string;
}

export interface SearchMissUpdatePatch {
  term?: string;
  isVisible?: boolean;
}

// Interface lintas modul (pola Section 4): di-inject ke SearchWordsUseCase
// (modul word) untuk mencatat pencarian kosong, dan dipakai modul sendiri
// untuk endpoint beranda + panel admin.
export interface SearchMissRepository {
  /**
   * Upsert istilah: hit_count + 1 kalau sudah pernah dicari. Best-effort.
   *
   * `searcherId` (opsional) = user yang sedang login. Dicatat di tabel
   * `search_miss_searchers` supaya feed `exclude_self` bisa menyembunyikan
   * miss yang dipicu user tersebut. Tanpa id (tamu) tidak ada yang dicatat:
   * miss tetap muncul untuk semua, seperti sebelumnya.
   *
   * `preferVisible` (G3): hanya untuk **insert baru**. Conflict tidak
   * mengubah `is_visible` (keputusan admin / nilai lama tetap). Return
   * `becameVisible` true hanya jika baris baru + visible.
   */
  record(input: {
    term: string;
    direction: SearchMissDirection;
    searcherId?: string;
    preferVisible?: boolean;
  }): Promise<{ id: string; becameVisible: boolean } | null>;
  /**
   * Counter pencarian harian (hit + miss) untuk chart dashboard.
   * Best-effort; upsert count+1 per hari WIB.
   */
  recordSearchDay(now?: Date): Promise<void>;
  /** Load miss aktif (deleted_at IS NULL). Null kalau tidak ada / dismissed. */
  findById(id: string): Promise<SearchMiss | null>;
  /**
   * Load miss aktif by term+direction (unik). Term dinormalisasi di impl
   * (trim+lower+collapse). Null kalau tidak ada / dismissed. Dipakai
   * auto-attach provenance saat create-word tanpa search_miss_id (#262).
   */
  findByTermAndDirection(
    term: string,
    direction: SearchMissDirection,
  ): Promise<SearchMiss | null>;
  list(filter: SearchMissListFilter): Promise<CursorPage<SearchMiss>>;
  /** Soft-delete (dismiss dari panel admin). Return false kalau tidak ada. */
  dismiss(id: string, actorId: string): Promise<boolean>;
  /**
   * Soft-delete massal (satu query IN). Return id yang benar-benar di-update
   * (sudah dismissed / tidak ada tidak ikut).
   */
  dismissMany(ids: string[], actorId: string): Promise<string[]>;
  /**
   * Partial update term / is_visible (14-api). Null kalau tidak ada.
   * Unique (term,direction) collision → throw ConflictError.
   */
  update(id: string, patch: SearchMissUpdatePatch): Promise<SearchMiss | null>;
  /**
   * Recompute denorm `is_fulfilled` + `has_pending_contribution` untuk satu miss.
   * Dipanggil setelah publish/review/resolve/record.
   */
  syncFlags(missId: string): Promise<void>;
  /**
   * Sync semua miss yang match lemma / variant / translation kata.
   * Dipakai setelah publish, soft-delete, atau unpublish.
   */
  syncFlagsForWord(word: { id: string; lemma: string }): Promise<void>;
}
