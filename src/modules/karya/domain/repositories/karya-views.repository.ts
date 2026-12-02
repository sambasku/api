export type KaryaRecordedAccessKind = 'listen' | 'watch' | 'trailer' | 'other';

/** Laporan view karya untuk Console. */
export interface KaryaViewReport {
  trend: Array<{ day: string; total: number }>;
  items: Array<{
    karyaId: string;
    title: string;
    slug: string;
    kind: string;
    views: number;
    lastViewed: string | null;
    accessListen: number;
    accessWatch: number;
    accessTrailer: number;
    accessOther: number;
  }>;
}

export interface KaryaViewsRepository {
  recordViewBySlug(slug: string, viewerKey: string): Promise<void>;
  recordAccessClickBySlug(
    slug: string,
    viewerKey: string,
    accessKind: KaryaRecordedAccessKind,
  ): Promise<void>;
  viewTotals(days: number | null): Promise<Map<string, number>>;
  viewReport(days: number): Promise<KaryaViewReport>;
}