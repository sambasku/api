import type { SearchIndexHit } from './search-index-hit';

/**
 * Port pencarian teks kata (hexagonal - api-base-stack.md Section 5).
 * Adapter FTS5 sekarang; Elasticsearch/Meilisearch nanti tanpa ubah use case.
 *
 * Kontrak minimal: ekspresi MATCH FTS5 sudah disusun repo (contains frasa
 * atau tokens_any OR); kembalikan word id + skor.
 */
export interface WordSearchIndex {
  /**
   * @param ftsMatch ekspresi MATCH (frasa dikutip atau token OR); dari
   * `buildWordSearchFtsMatch`
   * @param limit banyaknya hit maksimal
   * @param offset lewati N hit pertama (pagination offset FTS)
   */
  search(ftsMatch: string, limit: number, offset?: number): Promise<SearchIndexHit[]>;
}
