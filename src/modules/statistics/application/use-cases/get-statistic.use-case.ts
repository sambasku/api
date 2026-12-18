import { NotFoundError } from '@/shared/errors/app-error';
import type { AstDocumentV1, StatisticChartType } from '../../domain/ast';
import {
  applyAstRowFilter,
  injectTableRowNumbers,
  parseAstDocumentV1,
  probeAstAgainstRows,
} from '../../domain/ast';
import type { StatisticGeoEntity, StatisticOutputKind } from '../../domain/ast-v2';
import {
  effectiveCatalogGeoScope,
  extractInlineDataRows,
  parseAstDocumentV2,
  probeAstV2,
  sanitizeAstForWire,
} from '../../domain/ast-v2';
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
      geoScope: StatisticGeoEntity;
      outputKind: StatisticOutputKind;
      chartType: StatisticChartType;
      metadataTitle: string;
      titleTemplate: string;
      originUrl: string | null;
      provider: Pick<DataProvider, 'name' | 'url' | 'logoUrl' | 'description'>;
      astJson: string;
      astWire: Record<string, unknown>;
      rows: Record<string, unknown>[];
    }
  | {
      enabled: false;
      slug: string;
      reason: ConsumerDisableReason;
    };

const MAP_V1 = 1;
const MAP_V2 = 2;
const ADAPTER_OPENDATA = 'opendata_sambas_json_v1';
const ADAPTER_INLINE = 'ast_inline_v2';

const STATIC_KINDS = new Set<StatisticOutputKind>(['text', 'url', 'image']);

/** Link bagi pengguna (halaman web), bukan URL fetch JSON internal. */
export function resolveStatisticOriginUrl(sourcePageUrl: string): string | null {
  const page = sourcePageUrl.trim();
  return page.length > 0 ? page : null;
}

function filterEmptyYRows(ast: AstDocumentV1, rows: Record<string, unknown>[]) {
  const { field: yField, emptyAs } = ast.encoding.y;
  const isEmpty = (r: Record<string, unknown>) =>
    typeof r[yField] === 'string' && (r[yField] as string).trim() === '';
  return emptyAs === 'zero'
    ? rows.map((r) => (isEmpty(r) ? { ...r, [yField]: '0' } : r))
    : rows.filter((r) => !isEmpty(r));
}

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

  const originUrl = resolveStatisticOriginUrl(row.sourcePageUrl);

    if (row.mapVersion === MAP_V1 && row.sourceAdapter === ADAPTER_OPENDATA) {
      return this.executeOpendataV1(row, originUrl);
    }

    if (row.mapVersion === MAP_V2 && row.sourceAdapter === ADAPTER_INLINE) {
      return this.executeInlineV2(row, originUrl);
    }

    return { enabled: false, slug: row.slug, reason: 'ADAPTER_UNSUPPORTED' };
  }

  private async executeOpendataV1(
    row: Awaited<ReturnType<StatisticRepository['findStatisticBySlug']>> & object,
    originUrl: string | null,
  ): Promise<GetStatisticResult> {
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

    let rows = applyAstRowFilter(ast, upstream.rows);
    rows = filterEmptyYRows(ast, rows);
    rows = injectTableRowNumbers(ast, rows);
    const probe = probeAstAgainstRows(ast, rows, row.chartType, row.outputKind);
    if (probe !== 'OK') {
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    return {
      enabled: true,
      slug: row.slug,
      mapVersion: row.mapVersion,
      geoScope: row.geoScope,
      outputKind: row.outputKind,
      chartType: row.chartType,
      metadataTitle: row.metadataTitle,
      titleTemplate: row.titleTemplate,
      originUrl,
      provider: {
        name: row.provider.name,
        url: row.provider.url,
        logoUrl: row.provider.logoUrl,
        description: row.provider.description,
      },
      astJson: row.astJson,
      astWire: sanitizeAstForWire(row.astJson),
      rows,
    };
  }

  private executeInlineV2(
    row: Awaited<ReturnType<StatisticRepository['findStatisticBySlug']>> & object,
    originUrl: string | null,
  ): GetStatisticResult {
    const ast = parseAstDocumentV2(row.astJson);
    if (!ast) {
      return { enabled: false, slug: row.slug, reason: 'AST_INVALID' };
    }

    if (STATIC_KINDS.has(row.outputKind)) {
      const probe = probeAstV2(ast, [], row.chartType, row.outputKind);
      if (probe !== 'OK') {
        return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
      }
      return {
        enabled: true,
        slug: row.slug,
        mapVersion: row.mapVersion,
        geoScope: row.geoScope,
        outputKind: row.outputKind,
        chartType: row.chartType,
        metadataTitle: row.metadataTitle,
        titleTemplate: row.titleTemplate,
        originUrl,
        provider: {
          name: row.provider.name,
          url: row.provider.url,
          logoUrl: row.provider.logoUrl,
          description: row.provider.description,
        },
        astJson: row.astJson,
        astWire: sanitizeAstForWire(row.astJson),
        rows: [],
      };
    }

    const inlineRows = extractInlineDataRows(row.astJson);
    if (!inlineRows) {
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    let rows = applyAstRowFilter(ast as AstDocumentV1, inlineRows);
    rows = filterEmptyYRows(ast as AstDocumentV1, rows);
    rows = injectTableRowNumbers(ast as AstDocumentV1, rows);
    const probe = probeAstV2(ast, rows, row.chartType, row.outputKind);
    if (probe !== 'OK') {
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    return {
      enabled: true,
      slug: row.slug,
      mapVersion: row.mapVersion,
      geoScope: row.geoScope,
      outputKind: row.outputKind,
      chartType: row.chartType,
      metadataTitle: row.metadataTitle,
      titleTemplate: row.titleTemplate,
      originUrl,
      provider: {
        name: row.provider.name,
        url: row.provider.url,
        logoUrl: row.provider.logoUrl,
        description: row.provider.description,
      },
      astJson: row.astJson,
      astWire: sanitizeAstForWire(row.astJson),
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
      geoScope: effectiveCatalogGeoScope(s.geoScope, s.astJson),
      outputKind: s.outputKind,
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