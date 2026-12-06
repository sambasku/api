import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { meanings, words } from '@/shared/database/drizzle/schema';

/** Satu makna published yang sudah diverifikasi cukup untuk jadi referensi ensiklopedia. */
export const wordHasVerifiedMeaningSql = sql`exists (
  select 1 from ${meanings} m
  where m.word_id = ${words.id}
    and m.status = 'published'
    and m.is_verified = 1
    and m.deleted_at is null
)`;

/** Kata published, tidak dihapus, diverifikasi penuh ATAU punya makna verif. */
export function wordReferenceEligibleSql() {
  return and(
    eq(words.status, 'published'),
    isNull(words.deletedAt),
    or(eq(words.isVerified, true), wordHasVerifiedMeaningSql),
  );
}