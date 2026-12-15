import type { StatisticChartType } from '../ast';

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
  chartType: StatisticChartType;
  mapVersion: number;
  sourceAdapter: string;
  sourceUrl: string;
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
