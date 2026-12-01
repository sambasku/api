import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import type { GetPeriksaKataStatsUseCase } from '../../application/use-cases/get-periksa-kata-stats.use-case';

type AdminCtx = Context<{ Variables: AppVariables }>;

export class AdminPeriksaKataController {
  constructor(
    private readonly stats: GetPeriksaKataStatsUseCase,
  ) {}

  async getStats(c: AdminCtx, days: number) {
    const data = await this.stats.execute(days);
    return c.json({
      success: true as const,
      data: {
        days: data.days,
        summary: {
          meanings_verified_by_warga: data.summary.meaningsVerifiedByWarga,
          distinct_words_with_warga_meaning: data.summary.distinctWordsWithWargaMeaning,
          words_fully_attributed_warga: data.summary.wordsFullyAttributedWarga,
          pending_unverified_meanings: data.summary.pendingUnverifiedMeanings,
          pending_with_any_vote: data.summary.pendingWithAnyVote,
          meanings_rejected_by_warga: data.summary.meaningsRejectedByWarga,
          total_meaning_vote_rows: data.summary.totalMeaningVoteRows,
          unique_voters_on_meanings: data.summary.uniqueVotersOnMeanings,
        },
        thresholds: {
          auto_verify_by_vote_enabled: data.thresholds.autoVerifyByVoteEnabled,
          net_threshold: data.thresholds.netThreshold,
          unique_voters_threshold: data.thresholds.uniqueVotersThreshold,
        },
        daily_verified: data.dailyVerified.map((d) => ({
          date_wib: d.dateWib,
          count: d.count,
        })),
        recent_verified: data.recentVerified.map((r) => ({
          word_id: r.wordId,
          meaning_id: r.meaningId,
          lemma: r.lemma,
          verified_at: r.verifiedAt.toISOString(),
        })),
      },
    });
  }
}