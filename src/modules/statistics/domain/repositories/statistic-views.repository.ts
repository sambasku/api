/** Laporan view statistik untuk Console (analitik internal). */
export interface StatisticViewReport {
  /** `views` = total dibuka, `unique` = viewer unik per hari. */
  trend: Array<{ day: string; views: number; unique: number }>;
  items: Array<{
    statisticId: string;
    slug: string;
    title: string;
    views: number;
    uniqueViewers: number;
    lastViewed: string | null;
  }>;
}

export interface StatisticViewsRepository {
  recordViewBySlug(slug: string, viewerKey: string): Promise<void>;
  viewReport(days: number): Promise<StatisticViewReport>;
}
