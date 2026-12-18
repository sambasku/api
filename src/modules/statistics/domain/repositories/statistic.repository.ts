import type { StatisticChartType } from '../ast';
import type { StatisticGeoEntity, StatisticOutputKind } from '../ast-v2';
import type { DataProvider, DataStatistic, DataStatisticWithProvider } from '../entities/statistic.entity';

export interface CreateDataProviderInput {
  name: string;
  url: string;
  logoUrl?: string | null;
  description?: string | null;
}

export interface UpdateDataProviderInput {
  id: string;
  name?: string;
  url?: string;
  logoUrl?: string | null;
  description?: string | null;
}

export interface CreateDataStatisticInput {
  providerId: string;
  enabled?: boolean;
  geoScope: StatisticGeoEntity;
  outputKind: StatisticOutputKind;
  chartType: StatisticChartType;
  mapVersion?: number;
  sourceAdapter: string;
  sourceUrl: string;
  sourcePageUrl?: string;
  rowsPath?: string;
  metadataTitle: string;
  titleTemplate: string;
  astJson: string;
}

export interface UpdateDataStatisticInput {
  id: string;
  providerId?: string;
  enabled?: boolean;
  geoScope?: StatisticGeoEntity;
  outputKind?: StatisticOutputKind;
  chartType?: StatisticChartType;
  mapVersion?: number;
  sourceAdapter?: string;
  sourceUrl?: string;
  sourcePageUrl?: string;
  rowsPath?: string;
  metadataTitle?: string;
  titleTemplate?: string;
  astJson?: string;
}

export interface ListEnabledStatisticsPageInput {
  geoScope?: StatisticGeoEntity;
  /** Cari di judul metadata, template judul (tanpa {name}), atau nama provider; judul didahulukan. */
  q?: string;
  /** Cursor opaque dari `nextCursor` halaman sebelumnya. */
  before?: string;
  limit: number;
}

export interface ListEnabledStatisticsPageResult {
  items: DataStatisticWithProvider[];
  nextCursor: string | null;
}

export interface StatisticRepository {
  createProvider(input: CreateDataProviderInput): Promise<DataProvider>;
  updateProvider(input: UpdateDataProviderInput): Promise<DataProvider | null>;
  findProviderById(id: string): Promise<DataProvider | null>;
  listProviders(): Promise<DataProvider[]>;

  /** Slug yang sudah ada di antara kandidat (1 query IN). */
  findExistingSlugs(candidates: string[]): Promise<Set<string>>;
  createStatistic(input: CreateDataStatisticInput & { slug: string }): Promise<DataStatistic>;
  updateStatistic(input: UpdateDataStatisticInput): Promise<DataStatistic | null>;
  findStatisticById(id: string): Promise<DataStatistic | null>;
  findStatisticBySlug(slug: string): Promise<DataStatisticWithProvider | null>;
  listEnabledStatisticsPage(
    input: ListEnabledStatisticsPageInput,
  ): Promise<ListEnabledStatisticsPageResult>;
  listAllStatistics(): Promise<DataStatisticWithProvider[]>;
}
