import { describe, expect, it, vi } from 'vitest';
import { ConflictError } from '@/shared/errors/app-error';
import {
  CreateDataStatisticUseCase,
  slugifyStatistic,
} from '../../application/use-cases/admin-statistic.use-cases';
import type { DataStatistic } from '../../domain/entities/statistic.entity';
import type { StatisticRepository } from '../../domain/repositories/statistic.repository';

const astJson = JSON.stringify({
  reshape: { op: 'identity' },
  join: {
    local: { entity: 'kecamatan', field: 'name' },
    source: { field: 'uraian' },
    normalize: ['nfc', 'trim', 'collapseSpace'],
    aliases: [],
  },
  encoding: {
    x: { field: 'tahun', type: 'year', label: 'Tahun' },
    y: { field: 'jumlah', type: 'int', label: 'Jumlah', unit: 'Orang' },
    series: { field: 'keterangan', type: 'string', label: 'Jenis kelamin' },
  },
});

function saved(slug: string): DataStatistic {
  return {
    id: '01STATISTIC00000000000001',
    slug,
    providerId: '01PROVIDER000000000000001',
    categoryId: null,
    enabled: false,
    geoScope: 'kecamatan',
    outputKind: 'chart',
    chartType: 'line',
    mapVersion: 1,
    sourceAdapter: 'opendata_sambas_json_v1',
    sourceUrl: 'https://opendata.sambas.go.id/json/94',
    sourcePageUrl: '',
    rowsPath: 'data',
    metadataTitle: 'Penduduk Jenis Kelamin',
    titleTemplate: 'Penduduk Kec. {name}',
    astJson,
    createdAt: new Date(),
    updatedAt: null,
  };
}

function makeRepo(taken: Set<string>): StatisticRepository {
  return {
    listCategories: vi.fn(),
    findCategoryById: vi.fn(),
    findCategoryBySlug: vi.fn(),
    countStatisticsUsingCategory: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    createProvider: vi.fn(),
    updateProvider: vi.fn(),
    findProviderById: vi.fn().mockResolvedValue({ id: '01PROVIDER000000000000001' }),
    listProviders: vi.fn(),
    findExistingSlugs: vi.fn().mockResolvedValue(taken),
    createStatistic: vi.fn(async (input: { slug: string }) => saved(input.slug)),
    updateStatistic: vi.fn(),
    findStatisticById: vi.fn(),
    findStatisticBySlug: vi.fn(),
    listEnabledStatisticsPage: vi.fn(),
    listEnabledCategoryFacets: vi.fn(),
    listAllStatistics: vi.fn(),
  };
}

const input = {
  providerId: '01PROVIDER000000000000001',
  geoScope: 'kecamatan' as const,
  outputKind: 'chart' as const,
  chartType: 'line' as const,
  sourceAdapter: 'opendata_sambas_json_v1',
  sourceUrl: 'https://opendata.sambas.go.id/json/94',
  metadataTitle: 'Penduduk Jenis Kelamin',
  titleTemplate: 'Penduduk Kec. {name}',
  astJson,
};

describe('CreateDataStatisticUseCase slug', () => {
  it('slug dari judul metadata', async () => {
    const repo = makeRepo(new Set());
    const row = await new CreateDataStatisticUseCase(repo).execute(input);
    expect(slugifyStatistic(input.metadataTitle)).toBe('penduduk-jenis-kelamin');
    expect(row.slug).toBe('penduduk-jenis-kelamin');
  });

  it('bentrok dapat suffix, client tidak kirim slug', async () => {
    const repo = makeRepo(new Set(['penduduk-jenis-kelamin']));
    const row = await new CreateDataStatisticUseCase(repo).execute(input);
    expect(row.slug).toBe('penduduk-jenis-kelamin-2');
  });

  it('balapan unique di-retry tanpa error ke pemanggil', async () => {
    const repo = makeRepo(new Set());
    vi.mocked(repo.createStatistic)
      .mockRejectedValueOnce(new ConflictError('STATISTIC_SLUG_TAKEN', 'Slug statistik sudah dipakai'))
      .mockImplementationOnce(async (body) => saved(body.slug));
    const row = await new CreateDataStatisticUseCase(repo).execute(input);
    expect(row.slug.startsWith('penduduk-jenis-kelamin-')).toBe(true);
    expect(row.slug).not.toBe('penduduk-jenis-kelamin');
  });
});
