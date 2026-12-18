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

export interface DataStatistic {
  id: string;
  slug: string;
  providerId: string;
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
}
