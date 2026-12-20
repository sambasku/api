import type { RegionRepository } from '@/modules/region/domain/repositories/region.repository';
import { BadRequestError, NotFoundError } from '@/shared/errors/app-error';
import type { StatisticChartType } from '../../domain/ast';
import { parseAstDocumentV1 } from '../../domain/ast';
import {
  effectiveOpendataOutputKind,
  prepareOpendataV1Rows,
  probeOpendataV1Rows,
} from '../opendata-v1-contract';
import type { StatisticGeoEntity, StatisticOutputKind } from '../../domain/ast-v2';
import {
  consumerRowAstFromV2,
  effectiveCatalogGeoScope,
  effectiveCatalogOutputKind,
  effectiveInlineOutputKind,
  extractInlineDataRows,
  parseAstDocumentV2,
  probeAstV2,
  sanitizeAstForWire,
} from '../../domain/ast-v2';
import type { DataProvider, StatisticCategoryRef } from '../../domain/entities/statistic.entity';
import type {
  ListEnabledStatisticsPageInput,
  StatisticRepository,
} from '../../domain/repositories/statistic.repository';
import {
  fetchOpendataSambasJsonV1,
  type FetchFn,
} from '../../infrastructure/opendata-sambas-json.adapter';
import {
  buildConsumerFilterOptions,
  resolveActiveConsumerFilters,
} from '../../domain/statistic-filters';
import {
  parseSourceUrlMapFromAstJson,
  resolveVendorIdFromSourceUrlMap,
} from '../../domain/source-url-map';
import {
  resolveStatisticUrlField,
  STATISTIC_KABUPATEN_URL_CONTEXT,
  statisticUrlHasPlaceholder,
  statisticUrlTemplateRequiresIdWilayah,
  type StatisticUrlContext,
} from '../../domain/statistic-url-template';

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
      category: StatisticCategoryRef | null;
      provider: Pick<DataProvider, 'name' | 'url' | 'logoUrl' | 'description'>;
      astJson: string;
      astWire: Record<string, unknown>;
      rows: Record<string, unknown>[];
      activeFilters: Record<string, string>;
      filterOptions: Record<string, string[]>;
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

const STATIC_KINDS = new Set<StatisticOutputKind>([
  'text',
  'url',
  'image',
  'markdown',
]);

/** Link bagi pengguna (halaman web), bukan URL fetch JSON internal. */
export function resolveStatisticOriginUrl(
  sourcePageUrl: string,
  ctx?: StatisticUrlContext | null,
): string | null {
  const page = sourcePageUrl.trim();
  if (!page) return null;
  if (ctx && statisticUrlHasPlaceholder(page)) {
    return resolveStatisticUrlField(page, ctx);
  }
  return page;
}

export const STATISTIC_DETAIL_REGION_SLUG_QUERY = 'region_slug';

export class GetStatisticUseCase {
  constructor(
    private readonly repo: StatisticRepository,
    private readonly regionRepo: RegionRepository,
    private readonly fetchImpl: FetchFn = fetch,
  ) {}

  async execute(
    slug: string,
    filterQuery: Record<string, string | undefined> = {},
  ): Promise<GetStatisticResult> {
    const row = await this.repo.findStatisticBySlug(slug);
    if (!row) {
      throw new NotFoundError('STATISTIC_NOT_FOUND', 'Statistik tidak ditemukan');
    }

    if (!row.enabled) {
      return { enabled: false, slug: row.slug, reason: 'DISABLED' };
    }

    const { regionSlug, enumFilters } = splitStatisticDetailQuery(filterQuery);
    const urlCtx = await this.buildStatisticUrlContext(
      row.astJson,
      regionSlug,
      row.geoScope,
      row.sourceUrl,
      row.sourcePageUrl,
    );
    const needsUrlCtx = urlCtx !== null;
    const fetchSourceUrl = needsUrlCtx
      ? resolveStatisticUrlField(row.sourceUrl, urlCtx)
      : row.sourceUrl.trim();
    const originUrl = resolveStatisticOriginUrl(row.sourcePageUrl, urlCtx);

    if (row.mapVersion === MAP_V1 && row.sourceAdapter === ADAPTER_OPENDATA) {
      return this.executeOpendataV1(row, fetchSourceUrl, originUrl, enumFilters);
    }

    if (row.mapVersion === MAP_V2 && row.sourceAdapter === ADAPTER_INLINE) {
      return this.executeInlineV2(row, originUrl, enumFilters);
    }

    return { enabled: false, slug: row.slug, reason: 'ADAPTER_UNSUPPORTED' };
  }

  private async buildStatisticUrlContext(
    astJson: string,
    regionSlug: string | undefined,
    geoScope: StatisticGeoEntity,
    sourceUrl: string,
    sourcePageUrl: string,
  ): Promise<StatisticUrlContext | null> {
    const needs =
      statisticUrlHasPlaceholder(sourceUrl) ||
      statisticUrlHasPlaceholder(sourcePageUrl);
    if (!needs) return null;

    const mapResult = parseSourceUrlMapFromAstJson(astJson);
    if (mapResult === null) {
      throw new BadRequestError('AST_INVALID', 'source_url_map tidak valid di ast_json.');
    }
    const sourceUrlMap = mapResult ?? undefined;

    let regionId: string | null = null;
    let base: Omit<StatisticUrlContext, 'idWilayah'>;

    if (geoScope === 'kabupaten') {
      if (!regionSlug) {
        base = {
          name: STATISTIC_KABUPATEN_URL_CONTEXT.name,
          slug: STATISTIC_KABUPATEN_URL_CONTEXT.slug,
          code: STATISTIC_KABUPATEN_URL_CONTEXT.code,
        };
      } else {
        const region = await this.regionRepo.findBySlug(regionSlug);
        if (!region || region.status !== 'published') {
          throw new NotFoundError('REGION_NOT_FOUND', 'Wilayah tidak ditemukan');
        }
        regionId = region.id;
        base = { name: region.name, slug: region.slug, code: region.code };
      }
    } else {
      if (!regionSlug?.trim()) {
        throw new BadRequestError(
          'REGION_SLUG_REQUIRED',
          'Query region_slug wajib untuk URL sumber per wilayah.',
        );
      }
      const region = await this.regionRepo.findBySlug(regionSlug.trim());
      if (!region || region.status !== 'published') {
        throw new NotFoundError('REGION_NOT_FOUND', 'Wilayah tidak ditemukan');
      }
      if (geoScope === 'kecamatan' && region.type !== 'kecamatan') {
        throw new BadRequestError(
          'REGION_SCOPE_MISMATCH',
          'region_slug harus kecamatan untuk statistik ini.',
        );
      }
      if (geoScope === 'desa' && region.type !== 'desa') {
        throw new BadRequestError(
          'REGION_SCOPE_MISMATCH',
          'region_slug harus desa untuk statistik ini.',
        );
      }
      regionId = region.id;
      base = { name: region.name, slug: region.slug, code: region.code };
    }

    const idWilayah = resolveVendorIdFromSourceUrlMap(sourceUrlMap, regionId);
    if (
      (statisticUrlTemplateRequiresIdWilayah(sourceUrl) ||
        statisticUrlTemplateRequiresIdWilayah(sourcePageUrl)) &&
      !idWilayah
    ) {
      throw new BadRequestError(
        'SOURCE_URL_MAP_MISSING',
        'Wilayah ini belum punya entri di source_url_map.',
      );
    }

    return { ...base, idWilayah };
  }

  private async executeOpendataV1(
    row: Awaited<ReturnType<StatisticRepository['findStatisticBySlug']>> & object,
    fetchSourceUrl: string,
    originUrl: string | null,
    filterQuery: Record<string, string | undefined>,
  ): Promise<GetStatisticResult> {
    const ast = parseAstDocumentV1(row.astJson);
    if (!ast) {
      return { enabled: false, slug: row.slug, reason: 'AST_INVALID' };
    }

    const upstream = await fetchOpendataSambasJsonV1(
      fetchSourceUrl,
      row.rowsPath,
      this.fetchImpl,
    );
    if (!upstream.ok) {
      if (upstream.reason === 'UPSTREAM_DOWN') {
        return { enabled: false, slug: row.slug, reason: 'UPSTREAM_DOWN' };
      }
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    const filterOptions = buildConsumerFilterOptions(ast, upstream.rows);
    const resolved = resolveActiveConsumerFilters(ast, filterQuery, filterOptions);
    if (!resolved.ok) {
      throw new BadRequestError(
        'FILTER_INVALID',
        'Nilai filter tidak valid untuk statistik ini.',
      );
    }
    const rows = prepareOpendataV1Rows(ast, upstream.rows, resolved.active);
    const probe = probeOpendataV1Rows(ast, rows, row.chartType, row.outputKind);
    if (probe !== 'OK') {
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }
    const outputKind = effectiveOpendataOutputKind(ast, row.outputKind);

    return {
      enabled: true,
      slug: row.slug,
      mapVersion: row.mapVersion,
      geoScope: row.geoScope,
      outputKind,
      chartType: row.chartType,
      metadataTitle: row.metadataTitle,
      titleTemplate: row.titleTemplate,
      originUrl,
      category: row.category,
      provider: {
        name: row.provider.name,
        url: row.provider.url,
        logoUrl: row.provider.logoUrl,
        description: row.provider.description,
      },
      astJson: row.astJson,
      astWire: sanitizeAstForWire(row.astJson),
      rows,
      activeFilters: resolved.active,
      filterOptions,
    };
  }

  private executeInlineV2(
    row: Awaited<ReturnType<StatisticRepository['findStatisticBySlug']>> & object,
    originUrl: string | null,
    filterQuery: Record<string, string | undefined>,
  ): GetStatisticResult {
    const ast = parseAstDocumentV2(row.astJson);
    if (!ast) {
      return { enabled: false, slug: row.slug, reason: 'AST_INVALID' };
    }

    const outputKind = effectiveInlineOutputKind(ast, row.outputKind);

    if (STATIC_KINDS.has(outputKind)) {
      const probe = probeAstV2(ast, [], row.chartType, outputKind);
      if (probe !== 'OK') {
        return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
      }
      return {
        enabled: true,
        slug: row.slug,
        mapVersion: row.mapVersion,
        geoScope: row.geoScope,
        outputKind,
        chartType: row.chartType,
        metadataTitle: row.metadataTitle,
        titleTemplate: row.titleTemplate,
        originUrl,
        category: row.category,
        provider: {
          name: row.provider.name,
          url: row.provider.url,
          logoUrl: row.provider.logoUrl,
          description: row.provider.description,
        },
        astJson: row.astJson,
        astWire: sanitizeAstForWire(row.astJson),
        rows: [],
        activeFilters: {},
        filterOptions: {},
      };
    }

    const inlineRows = extractInlineDataRows(row.astJson);
    if (!inlineRows) {
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    const consumerAst = consumerRowAstFromV2(ast);
    const filterOptions = buildConsumerFilterOptions(consumerAst, inlineRows);
    const resolved = resolveActiveConsumerFilters(consumerAst, filterQuery, filterOptions);
    if (!resolved.ok) {
      throw new BadRequestError(
        'FILTER_INVALID',
        'Nilai filter tidak valid untuk statistik ini.',
      );
    }
    const rows = prepareOpendataV1Rows(consumerAst, inlineRows, resolved.active);
    const probe = probeAstV2(ast, rows, row.chartType, outputKind);
    if (probe !== 'OK') {
      return { enabled: false, slug: row.slug, reason: 'CONTRACT_BROKEN' };
    }

    return {
      enabled: true,
      slug: row.slug,
      mapVersion: row.mapVersion,
      geoScope: row.geoScope,
      outputKind,
      chartType: row.chartType,
      metadataTitle: row.metadataTitle,
      titleTemplate: row.titleTemplate,
      originUrl,
      category: row.category,
      provider: {
        name: row.provider.name,
        url: row.provider.url,
        logoUrl: row.provider.logoUrl,
        description: row.provider.description,
      },
      astJson: row.astJson,
      astWire: sanitizeAstForWire(row.astJson),
      rows,
      activeFilters: resolved.active,
      filterOptions,
    };
  }
}

function splitStatisticDetailQuery(
  filterQuery: Record<string, string | undefined>,
): { regionSlug: string | undefined; enumFilters: Record<string, string | undefined> } {
  const { [STATISTIC_DETAIL_REGION_SLUG_QUERY]: regionSlug, ...rest } = filterQuery;
  return {
    regionSlug: regionSlug?.trim() || undefined,
    enumFilters: rest,
  };
}

export class ListEnabledStatisticCategoryFacetsUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  execute() {
    return this.repo.listEnabledCategoryFacets();
  }
}

export class ListEnabledStatisticsUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: ListEnabledStatisticsPageInput) {
    const { items: rows, nextCursor } = await this.repo.listEnabledStatisticsPage({
      geoScope: input.geoScope,
      categorySlug: input.categorySlug,
      q: input.q,
      before: input.before,
      limit: input.limit,
    });
    const items = rows.map((s) => ({
      slug: s.slug,
      geoScope: effectiveCatalogGeoScope(s.geoScope, s.astJson),
      outputKind: effectiveCatalogOutputKind(s.outputKind, s.astJson),
      chartType: s.chartType,
      mapVersion: s.mapVersion,
      metadataTitle: s.metadataTitle,
      titleTemplate: s.titleTemplate,
      category: s.category,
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