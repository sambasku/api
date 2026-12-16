import { NotFoundError } from '@/shared/errors/app-error';
import type { AstDocumentV1, StatisticChartType } from '../../domain/ast';
import { parseAstDocumentV1, probeAstAgainstRows } from '../../domain/ast';
import type { DataProvider } from '../../domain/entities/statistic.entity';
import type {
  ListEnabledStatisticsPageInput,
  StatisticRepository,
} from '../../domain/repositories/statistic.repository';
import {
  fetchOpendataSambasJsonV1,
  type FetchFn,
} from '../../infrastructure/opendata-sambas-json.adapter';

export type ConsumerDisableReason =
  | 'DISABLED'
  | 'ADAPTER_UNSUPPORTED'
  | 'MAP_VERSION_UNSUPPORTED'
  | 'AST_INVALID'
  | 'CONTRACT_BROKEN'
  | 'UPSTREAM_DOWN';

export type GetStatisticResult =
  | {
      enabled: true;
      slug: string;
      mapVersion: number;
      chartType: StatisticChartType;
      metadataTitle: string;
      titleTemplate: string;
      provider: Pick<DataProvider, 'name' | 'url' | 'logoUrl' | 'description'>;
      ast: AstDocumentV1;
      rows: Record<string, unknown>[];
    }
  | {
      enabled: false;
      slug: string;
      reason: ConsumerDisableReason;
    };

const SUPPORTED_MAP_VERSION = 1;
const SUPPORTED_ADAPTER = 'opendata_sambas_json_v1';

export class GetStatisticUseCase {
  constructor(
    private readonly repo: StatisticRepository,
    private readonly fetchImpl: FetchFn = fetch,
  ) {}

  async execute(slug: string): Promise<GetStatisticResult> {
    const row = await this.repo.findStatisticBySlug(slug);
    if (!row) {
      throw new NotFoundError('STATISTIC_NOT_FOUND', 'Statistik tidak ditemukan');
    }

    if (!row.enabled) {
      return { enabled: false, slug: row.slug, reason: 'DISABLED' };
    }

    if (row.mapVersion !== SUPPORTED_MAP_VERSION) {
      return { enabled: false, slug: row.slug, reason: 'MAP_VERSION_UNSUPPORTED' };
    }

    if (row.sourceAdapter !== SUPPORTED_ADAPTER) {
      return { enabled: false, slug: row.slug, reason: 'ADAPTER_UNSUPPORTED' };
    }

    const ast = parseAstDocumentV1(row.astJson);
    if (!ast) {
      return { enabled: false, slug: row.slug, reason: 'AST_INVALID' };
    }

    const upstream = await fetchOpendataSambasJsonV1(
      row.sourceUrl,
      row.rowsPath,
      this.fetchImpl,
    );
    if (!upstream.ok) {
      if (upstream.reason === 'UPSTREAM_DOWN') {
        return { enabled: false, slug: row.slug, reason: 'UPSTREAM_DOWN' };
      }
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    // Sel Y kosong (mis. 2023 di Open Data 101). Mobile menolak sel Y kosong.
    // Default: buang baris (tahun bolong = garis putus). `emptyAs: 'zero'`:
    // baca sebagai 0 (hanya bila penyedia memang mengosongkan untuk nol).
    const { field: yField, emptyAs } = ast.encoding.y;
    const isEmpty = (r: Record<string, unknown>) =>
      typeof r[yField] === 'string' && r[yField].trim() === '';
    const rows =
      emptyAs === 'zero'
        ? upstream.rows.map((r) => (isEmpty(r) ? { ...r, [yField]: '0' } : r))
        : upstream.rows.filter((r) => !isEmpty(r));

    const probe = probeAstAgainstRows(ast, rows, row.chartType);
    if (probe !== 'OK') {
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    return {
      enabled: true,
      slug: row.slug,
      mapVersion: row.mapVersion,
      chartType: row.chartType,
      metadataTitle: row.metadataTitle,
      titleTemplate: row.titleTemplate,
      provider: {
        name: row.provider.name,
        url: row.provider.url,
        logoUrl: row.provider.logoUrl,
        description: row.provider.description,
      },
      ast,
      rows,
    };
  }
}

export class ListEnabledStatisticsUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: ListEnabledStatisticsPageInput) {
    const { items: rows, nextCursor } = await this.repo.listEnabledStatisticsPage(input);
    const items = rows.map((s) => ({
      slug: s.slug,
      chartType: s.chartType,
      mapVersion: s.mapVersion,
      metadataTitle: s.metadataTitle,
      titleTemplate: s.titleTemplate,
      provider: {
        name: s.provider.name,
        url: s.provider.url,
        logoUrl: s.provider.logoUrl,
        description: s.provider.description,
      },
    }));
    return { items, nextCursor };
  }
}
