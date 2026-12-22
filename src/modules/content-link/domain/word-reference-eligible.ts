import { and, eq, isNull, or, sql, type AnyColumn } from 'drizzle-orm';
import { meanings, words } from '@/shared/database/drizzle/schema';

/** EXISTS satu makna published terverifikasi milik kata `wordId` (boleh kolom alias). */
export function hasVerifiedMeaningSql(wordId: AnyColumn) {
  return sql`exists (
  select 1 from ${meanings} m
  where m.word_id = ${wordId}
    and m.status = 'published'
    and m.is_verified = 1
    and m.deleted_at is null
)`;
}

/** Satu makna published yang sudah diverifikasi cukup untuk jadi referensi ensiklopedia. */
export const wordHasVerifiedMeaningSql = hasVerifiedMeaningSql(words.id);

/**
 * Kata dipercaya untuk pembaca publik: terverifikasi penuh ATAU punya minimal
 * satu makna terverifikasi (mobile#596). `is_verified` kata = SEMUA makna
 * terverifikasi, jadi tidak boleh dipakai sendirian sebagai syarat tayang.
 */
export function wordTrustedSql(word: { id: AnyColumn; isVerified: AnyColumn }) {
  return or(eq(word.isVerified, true), hasVerifiedMeaningSql(word.id));
}

/** Kata published, tidak dihapus, diverifikasi penuh ATAU punya makna verif. */
export function wordReferenceEligibleSql() {
  return and(eq(words.status, 'published'), isNull(words.deletedAt), wordTrustedSql(words));
}
