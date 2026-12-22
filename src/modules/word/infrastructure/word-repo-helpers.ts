import { isForeignKeyViolation, isUniqueViolation } from '@/shared/database/drizzle/sqlite-errors';
import type { AppTransaction } from '@/shared/database/drizzle/client';
import { ValidationError } from '@/shared/errors/app-error';
import type { ChildStatus, WordStatus } from '../domain/entities/word.entity';

/** Tipe transaction Drizzle - dipakai helper yang menerima tx. */
export type Tx = AppTransaction;

export function verificationCols(isVerified: boolean, actorId: string, at = new Date()) {
  return isVerified
    ? { verifiedBy: actorId, verifiedAt: at }
    : { verifiedBy: null, verifiedAt: null };
}

export function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/** Cara cocokkan `q` di GET /words/search (mobile#579). */
export type WordSearchQMatch = 'contains' | 'tokens_any';

/** Pencarian natural: "paddas aek" = cocok %paddas% ATAU %aek% (max 5 token). */
export function searchTerms(q: string): string[] {
  return [...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 5);
}

export interface ResolvedWordSearchMatch {
  qMatch: WordSearchQMatch;
  /** Frasa trim lowercase (mode contains). */
  phrase: string;
  /** Token unik max 5 (mode tokens_any). */
  terms: string[];
}

export function resolveWordSearchMatch(
  q: string,
  qMatch: WordSearchQMatch = 'contains',
): ResolvedWordSearchMatch {
  const trimmed = q.trim();
  if (qMatch === 'tokens_any') {
    return {
      qMatch,
      phrase: trimmed.toLowerCase(),
      terms: searchTerms(q),
    };
  }
  return {
    qMatch: 'contains',
    phrase: trimmed.toLowerCase(),
    terms: trimmed ? [trimmed.toLowerCase()] : [],
  };
}

/** Trigram FTS butuh ≥3 char (satu frasa atau salah satu token). */
export function wordSearchFtsEligible(resolved: ResolvedWordSearchMatch): boolean {
  if (resolved.qMatch === 'contains') {
    return resolved.phrase.length >= 3;
  }
  return resolved.terms.some((t) => t.length >= 3);
}

/** Ekspresi MATCH FTS5; null = caller pakai LIKE path. */
export function buildWordSearchFtsMatch(resolved: ResolvedWordSearchMatch): string | null {
  if (resolved.qMatch === 'contains') {
    if (resolved.phrase.length < 3) return null;
    return `"${resolved.phrase.replaceAll('"', '')}"`;
  }
  const usable = resolved.terms.filter((t) => t.length >= 3);
  if (usable.length === 0) return null;
  return usable.map((t) => `"${t.replaceAll('"', '')}"`).join(' OR ');
}

/**
 * Anak yang ikut submit kata mengikuti gerbang kata-nya: kata pending → anak
 * pending; approve/reject kata ikut memutuskan nasib anak.
 */
export function childStatusOf(wordStatus: WordStatus): ChildStatus {
  return wordStatus === 'published' ? 'published' : 'pending_review';
}

/**
 * Antrean mengikuti "perlu dicek", bukan "belum tayang".
 * pending_review (legacy) dan published belum diverifikasi = pending.
 */
export function contributionStatusOf(status: string, isVerified: boolean): 'pending' | 'approved' {
  if (status === 'pending_review') return 'pending';
  if (status === 'published' && !isVerified) return 'pending';
  return 'approved';
}

/** Mapping error SQLite/Postgres untuk insert kontribusi media - jangan bocor 500. */
export function mapMediaViolation(err: unknown, uniqueField: string): void {
  if (isForeignKeyViolation(err)) {
    throw new ValidationError([
      { field: '', message: 'Referensi data tidak valid (data terkait mungkin sudah dihapus)' },
    ]);
  }
  if (isUniqueViolation(err)) {
    throw new ValidationError([{ field: uniqueField, message: 'Data duplikat - sudah ada entri yang sama' }]);
  }
}
