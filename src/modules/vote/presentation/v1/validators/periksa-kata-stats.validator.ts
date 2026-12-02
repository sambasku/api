import { z } from 'zod';

export const periksaKataStatsQuerySchema = z.object({
  days: z.coerce.number().int().default(28),
});

const summarySchema = z.object({
  meanings_verified_by_warga: z.number().int(),
  distinct_words_with_warga_meaning: z.number().int(),
  words_fully_attributed_warga: z.number().int(),
  pending_unverified_meanings: z.number().int(),
  pending_with_any_vote: z.number().int(),
  meanings_rejected_by_warga: z.number().int(),
  total_meaning_vote_rows: z.number().int(),
  unique_voters_on_meanings: z.number().int(),
});

const dailySchema = z.object({
  date_wib: z.string(),
  count: z.number().int(),
});

const recentSchema = z.object({
  word_id: z.string(),
  meaning_id: z.string(),
  lemma: z.string(),
  verified_at: z.string().datetime(),
});

const thresholdsSchema = z.object({
  auto_verify_by_vote_enabled: z.boolean(),
  net_threshold: z.number().int(),
  unique_voters_threshold: z.number().int(),
});

export const periksaKataStatsResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    days: z.number().int(),
    summary: summarySchema,
    thresholds: thresholdsSchema,
    daily_verified: z.array(dailySchema),
    recent_verified: z.array(recentSchema),
  }),
});