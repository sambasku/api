import type { StatisticChartType } from '../ast';
import type { StatisticGeoEntity, StatisticOutputKind } from '../ast-v2';
import type {
  DataProvider,
  DataStatistic,
  DataStatisticWithProvider,
  StatisticCategory,
  StatisticCategoryFacet,
} from '../entities/statistic.entity';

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

export interface CreateStatisticCategoryInput {
  slug: string;
  label: string;
  sortOrder?: number;
}

export interface UpdateStatisticCategoryInput {
  id: string;
  slug?: string;
  label?: string;
  sortOrder?: number;
}

export interface CreateDataStatisticInput {
  providerId: string;
  categoryId?: string | null;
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
  categoryId?: string | null;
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
  categorySlug?: string;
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

  listCategories(): Promise<StatisticCategory[]>;
  findCategoryById(id: string): Promise<StatisticCategory | null>;
  findCategoryBySlug(slug: string): Promise<StatisticCategory | null>;
  countStatisticsUsingCategory(categoryId: string): Promise<number>;
  createCategory(input: CreateStatisticCategoryInput): Promise<StatisticCategory>;
  updateCategory(input: UpdateStatisticCategoryInput): Promise<StatisticCategory | null>;
  deleteCategory(id: string): Promise<boolean>;

  /** Slug yang sudah ada di antara kandidat (1 query IN). */
  findExistingSlugs(candidates: string[]): Promise<Set<string>>;
  createStatistic(input: CreateDataStatisticInput & { slug: string }): Promise<DataStatistic>;
  updateStatistic(input: UpdateDataStatisticInput): Promise<DataStatistic | null>;
  findStatisticById(id: string): Promise<DataStatistic | null>;
  findStatisticBySlug(slug: string): Promise<DataStatisticWithProvider | null>;
  listEnabledStatisticsPage(
    input: ListEnabledStatisticsPageInput,
  ): Promise<ListEnabledStatisticsPageResult>;
  listEnabledCategoryFacets(): Promise<StatisticCategoryFacet[]>;
  listAllStatistics(): Promise<DataStatisticWithProvider[]>;
}