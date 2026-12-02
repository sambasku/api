/** Agregat admin Periksa Kata / Voting Warga (GET /admin/periksa-kata/stats). */
export interface PeriksaKataStatsSummary {
  meaningsVerifiedByWarga: number;
  distinctWordsWithWargaMeaning: number;
  wordsFullyAttributedWarga: number;
  pendingUnverifiedMeanings: number;
  pendingWithAnyVote: number;
  meaningsRejectedByWarga: number;
  totalMeaningVoteRows: number;
  uniqueVotersOnMeanings: number;
}

export interface PeriksaKataDailyVerified {
  dateWib: string;
  count: number;
}

export interface PeriksaKataRecentVerified {
  wordId: string;
  meaningId: string;
  lemma: string;
  verifiedAt: Date;
}

export interface PeriksaKataStatsThresholds {
  autoVerifyByVoteEnabled: boolean;
  netThreshold: number;
  uniqueVotersThreshold: number;
}

export interface PeriksaKataStats {
  days: number;
  summary: PeriksaKataStatsSummary;
  thresholds: PeriksaKataStatsThresholds;
  dailyVerified: PeriksaKataDailyVerified[];
  recentVerified: PeriksaKataRecentVerified[];
}