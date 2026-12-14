import { ValidationError } from '@/shared/errors/app-error';
import type { WordSummary } from '../../domain/entities/word.entity';
import {
  decodeListCursor,
  type CursorPage,
  type WordRepository,
} from '../../domain/repositories/word.repository';
import { publicReadGate } from '../utils/resolve-publication';

export interface ListWordsQuery {
  q: string;
  /** Satu huruf A-Z untuk jump prefix (panel beranda). */
  letter?: string;
  limit: number;
  cursor?: string;
  wordType?: string;
  isVerified?: boolean;
  /** Filter kategori (api#50): id ULID atau nama case-insensitive. */
  category?: string;
  /** Multi id kategori (OR). Mengalahkan `category` bila non-kosong. */
  categories?: string[];
  hasAudio?: boolean;
  hasImage?: boolean;
  hasExample?: boolean;
  hasPronunciation?: boolean;
  /** Role dari soft auth - gate verifikator (pending_review + published). */
  viewerRoles?: string[];
  /** Picker referensi konten: published + verif atau makna verif. */
  referenceEligible?: boolean;
}

export interface ListWordsResult extends CursorPage<WordSummary> {
  meta: { limit: number; next_cursor: string | null; has_more: boolean };
}

/**
 * Daftar semua kata A-Z publik (18-api-list-words.md). TIPIS seperti
 * ListAdminWordsUseCase - TIDAK merekam search-miss: browsing daftar
 * bukan pencarian gagal (miss hanya di /words/search, kontrak 12).
 */
export class ListWordsUseCase {
  constructor(private readonly wordRepo: WordRepository) {}

  async execute(query: ListWordsQuery): Promise<ListWordsResult> {
    let cursor: { lemma: string; id: string } | undefined;
    if (query.cursor) {
      try {
        cursor = decodeListCursor(query.cursor);
      } catch {
        throw new ValidationError([{ field: 'cursor', message: 'Format cursor tidak valid' }]);
      }
    }

    const gate = publicReadGate(query.viewerRoles);
    // Query is_verified dari klien diabaikan; gate publik memaksa verified.
    // reference_eligible = filter picker tautan; abaikan gate verifikator.
    const enrichment = {
      category: query.category?.trim() || undefined,
      categories: query.categories,
      hasAudio: query.hasAudio === true ? true : undefined,
      hasImage: query.hasImage === true ? true : undefined,
      hasExample: query.hasExample === true ? true : undefined,
      hasPronunciation: query.hasPronunciation === true ? true : undefined,
    };
    const { items, nextCursor, hasMore } = await this.wordRepo.listAtoZ(
      query.referenceEligible
        ? {
            q: query.q.trim(),
            letter: query.letter,
            limit: query.limit,
            wordType: query.wordType,
            ...enrichment,
            cursor,
            referenceEligible: true,
          }
        : {
            q: query.q.trim(),
            letter: query.letter,
            limit: query.limit,
            wordType: query.wordType,
            ...enrichment,
            cursor,
            ...(gate.statuses ? { statuses: gate.statuses } : { published: true }),
            ...(gate.isVerified === true ? { isVerified: true } : {}),
          },
    );

    return {
      items,
      nextCursor,
      hasMore,
      meta: { limit: query.limit, next_cursor: nextCursor, has_more: hasMore },
    };
  }
}
