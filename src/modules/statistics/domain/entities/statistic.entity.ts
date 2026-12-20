import type { StatisticChartType } from '../ast';
import type { StatisticGeoEntity, StatisticOutputKind } from '../ast-v2';

export interface DataProvider {
  id: string;
  name: string;
  url: string;
  logoUrl: string | null;
  description: string | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface StatisticCategory {
  id: string;
  slug: string;
  label: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date | null;
}

/** Referensi kategori di wire publik (tanpa id internal). */
export interface StatisticCategoryRef {
  slug: string;
  label: string;
}

export interface StatisticCategoryFacet {
  slug: string;
  label: string;
  count: number;
}

export interface DataStatistic {
  id: string;
  slug: string;
  providerId: string;
  categoryId: string | null;
  enabled: boolean;
  geoScope: StatisticGeoEntity;
  outputKind: StatisticOutputKind;
  chartType: StatisticChartType;
  mapVersion: number;
  sourceAdapter: string;
  sourceUrl: string;
  sourcePageUrl: string;
  rowsPath: string;
  metadataTitle: string;
  titleTemplate: string;
  astJson: string;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface DataStatisticWithProvider extends DataStatistic {
  provider: DataProvider;
  category: StatisticCategoryRef | null;
}