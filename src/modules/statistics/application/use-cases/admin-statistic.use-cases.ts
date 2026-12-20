import { BadRequestError, ConflictError, NotFoundError } from '@/shared/errors/app-error';
import { parseAstDocumentV1, type StatisticChartType } from '../../domain/ast';
import {
  geoScopeMatchesEntity,
  parseAstDocumentV2,
  type StatisticGeoEntity,
  type StatisticOutputKind,
} from '../../domain/ast-v2';
import type { FetchFn } from '../../infrastructure/opendata-sambas-json.adapter';
import {
  astProbeReasonMessage,
  probeOpendataV1Master,
} from '../opendata-v1-contract';
import type {
  CreateDataProviderInput,
  CreateDataStatisticInput,
  StatisticRepository,
  UpdateDataProviderInput,
  UpdateDataStatisticInput,
} from '../../domain/repositories/statistic.repository';
import { resolveOptionalCategoryId } from './admin-statistic-category.use-cases';
import {
  parseSourceUrlMapFromAstJson,
  probeIdWilayahFromMap,
} from '../../domain/source-url-map';
import {
  resolveStatisticUrlField,
  STATISTIC_URL_PROBE_CONTEXT,
  statisticUrlHasPlaceholder,
  statisticUrlTemplateRequiresIdWilayah,
} from '../../domain/statistic-url-template';

/** Slug dari judul metadata. Huruf kecil, hyphen, max 100. */
export function slugifyStatistic(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return base || 'statistik';
}

/** Kandidat base, base-2..20 dicek satu query. Sisa bentrok: suffix waktu. */
async function uniqueSlug(repo: StatisticRepository, title: string): Promise<string> {
  const base = slugifyStatistic(title);
  const candidates = [base];
  for (let i = 2; i <= 20; i++) candidates.push(`${base}-${i}`);
  const taken = await repo.findExistingSlugs(candidates);
  return candidates.find((slug) => !taken.has(slug)) ?? `${base}-${Date.now()}`;
}

function assertStatisticContract(input: {
  mapVersion?: number;
  sourceAdapter: string;
  sourceUrl?: string;
  geoScope: StatisticGeoEntity;
  outputKind: StatisticOutputKind;
  astJson: string;
}): void {
  const mapVersion = input.mapVersion ?? 1;
  if (mapVersion === 1) {
    if (input.sourceAdapter !== 'opendata_sambas_json_v1') {
      throw new BadRequestError('VALIDATION_ERROR', 'Adapter map v1', [
        { field: 'source_adapter', message: 'Pakai opendata_sambas_json_v1' },
      ]);
    }
    if (!input.sourceUrl?.trim()) {
      throw new BadRequestError('VALIDATION_ERROR', 'source_url wajib', [
        { field: 'source_url', message: 'URL sumber wajib untuk Open Data' },
      ]);
    }
    const ast = parseAstDocumentV1(input.astJson);
    if (!ast) {
      throw new BadRequestError(
        'AST_INVALID',
        'ast_json tidak sesuai map version 1. Lihat STATISTIC_AST_BOOK.md',
      );
    }
    const entity = ast.join.local.entity;
    if (!geoScopeMatchesEntity(input.geoScope, entity)) {
      throw new BadRequestError('VALIDATION_ERROR', 'geo_scope v1', [
        {
          field: 'geo_scope',
          message: 'geo_scope harus sama dengan join.local.entity (kecamatan atau kabupaten)',
        },
      ]);
    }
    if (
      ast.encoding.table_columns != null &&
      ast.encoding.table_columns.length > 0 &&
      input.outputKind !== 'table'
    ) {
      throw new BadRequestError('VALIDATION_ERROR', 'output_kind tabel', [
        {
          field: 'output_kind',
          message: 'Pakai table bila ast_json punya encoding.table_columns',
        },
      ]);
    }
    return;
  }

  if (mapVersion !== 2 || input.sourceAdapter !== 'ast_inline_v2') {
    throw new BadRequestError('VALIDATION_ERROR', 'Adapter map v2', [
      { field: 'source_adapter', message: 'Pakai ast_inline_v2 dengan map_version 2' },
    ]);
  }

  const ast = parseAstDocumentV2(input.astJson);
  if (!ast) {
    throw new BadRequestError(
      'AST_INVALID',
      'ast_json tidak sesuai map version 2. Lihat STATISTIC_AST_BOOK.md',
    );
  }
  if (!geoScopeMatchesEntity(input.geoScope, ast.join.local.entity)) {
    throw new BadRequestError('VALIDATION_ERROR', 'geo_scope tidak cocok join', [
      { field: 'geo_scope', message: 'geo_scope harus sama dengan join.local.entity' },
    ]);
  }
}

const ADAPTER_OPENDATA = 'opendata_sambas_json_v1';

async function assertOpendataLiveProbe(input: {
  mapVersion?: number;
  sourceAdapter: string;
  sourceUrl?: string;
  rowsPath: string;
  astJson: string;
  chartType: StatisticChartType;
  outputKind: StatisticOutputKind;
  fetchImpl?: FetchFn;
}): Promise<void> {
  const mapVersion = input.mapVersion ?? 1;
  if (mapVersion !== 1 || input.sourceAdapter !== ADAPTER_OPENDATA) return;
  const ast = parseAstDocumentV1(input.astJson);
  const rawSource = input.sourceUrl?.trim();
  if (!ast || !rawSource) return;
  const mapParsed = parseSourceUrlMapFromAstJson(input.astJson);
  if (mapParsed === null) {
    throw new BadRequestError('AST_INVALID', 'source_url_map tidak valid di ast_json.');
  }
  const probeCtx = {
    ...STATISTIC_URL_PROBE_CONTEXT,
    idWilayah:
      probeIdWilayahFromMap(mapParsed ?? undefined) ??
      STATISTIC_URL_PROBE_CONTEXT.idWilayah,
  };
  if (
    statisticUrlTemplateRequiresIdWilayah(rawSource) &&
    !probeCtx.idWilayah
  ) {
    throw new BadRequestError('VALIDATION_ERROR', 'source_url_map wajib untuk {id_wilayah}', [
      { field: 'ast_json', message: 'Tambah source_url_map dengan localId + to.' },
    ]);
  }
  const sourceUrl = statisticUrlHasPlaceholder(rawSource)
    ? resolveStatisticUrlField(rawSource, probeCtx)
    : rawSource;
  const result = await probeOpendataV1Master({
    sourceUrl,
    rowsPath: input.rowsPath,
    ast,
    chartType: input.chartType,
    outputKind: input.outputKind,
    fetchImpl: input.fetchImpl,
  });
  if (result.ok) return;
  const message =
    result.reason === 'UPSTREAM_DOWN'
      ? 'Sumber Open Data tidak bisa dijangkau. Coba lagi atau cek source_url.'
      : result.reason === 'CONTRACT_BROKEN'
        ? 'Struktur JSON sumber tidak bisa dipetakan.'
        : astProbeReasonMessage(result.reason);
  throw new BadRequestError('CONTRACT_BROKEN', 'AST tidak cocok dengan data sumber', [
    { field: 'ast_json', message },
  ]);
}

export class CreateDataProviderUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  execute(input: CreateDataProviderInput) {
    return this.repo.createProvider(input);
  }
}

export class UpdateDataProviderUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: UpdateDataProviderInput) {
    const updated = await this.repo.updateProvider(input);
    if (!updated) {
      throw new NotFoundError('PROVIDER_NOT_FOUND', 'Provider tidak ditemukan');
    }
    return updated;
  }
}

export class ListDataProvidersUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  execute() {
    return this.repo.listProviders();
  }
}

export class CreateDataStatisticUseCase {
  constructor(
    private readonly repo: StatisticRepository,
    private readonly fetchImpl?: FetchFn,
  ) {}

  async execute(input: CreateDataStatisticInput) {
    assertStatisticContract({
      mapVersion: input.mapVersion,
      sourceAdapter: input.sourceAdapter,
      sourceUrl: input.sourceUrl,
      geoScope: input.geoScope,
      outputKind: input.outputKind,
      astJson: input.astJson,
    });
    await assertOpendataLiveProbe({
      mapVersion: input.mapVersion,
      sourceAdapter: input.sourceAdapter,
      sourceUrl: input.sourceUrl,
      rowsPath: input.rowsPath ?? 'data',
      astJson: input.astJson,
      chartType: input.chartType,
      outputKind: input.outputKind,
      fetchImpl: this.fetchImpl,
    });
    const provider = await this.repo.findProviderById(input.providerId);
    if (!provider) {
      throw new BadRequestError('VALIDATION_ERROR', 'Provider tidak ditemukan', [
        { field: 'provider_id', message: 'Pilih provider yang masih ada' },
      ]);
    }
    const categoryId = await resolveOptionalCategoryId(this.repo, input.categoryId);
    const slug = await uniqueSlug(this.repo, input.metadataTitle);
    try {
      return await this.repo.createStatistic({
        ...input,
        categoryId: categoryId ?? null,
        slug,
      });
    } catch (e) {
      if (e instanceof ConflictError && e.errorCode === 'STATISTIC_SLUG_TAKEN') {
        return this.repo.createStatistic({
          ...input,
          categoryId: categoryId ?? null,
          slug: `${slugifyStatistic(input.metadataTitle)}-${Date.now()}`,
        });
      }
      throw e;
    }
  }
}

export class UpdateDataStatisticUseCase {
  constructor(
    private readonly repo: StatisticRepository,
    private readonly fetchImpl?: FetchFn,
  ) {}

  async execute(input: UpdateDataStatisticInput) {
    const existing = await this.repo.findStatisticById(input.id);
    if (!existing) {
      throw new NotFoundError('STATISTIC_NOT_FOUND', 'Statistik tidak ditemukan');
    }
    if (
      input.astJson !== undefined ||
      input.mapVersion !== undefined ||
      input.sourceAdapter !== undefined ||
      input.geoScope !== undefined ||
      input.outputKind !== undefined ||
      input.chartType !== undefined ||
      input.sourceUrl !== undefined ||
      input.rowsPath !== undefined
    ) {
      assertStatisticContract({
        mapVersion: input.mapVersion ?? existing.mapVersion,
        sourceAdapter: input.sourceAdapter ?? existing.sourceAdapter,
        sourceUrl: input.sourceUrl ?? existing.sourceUrl,
        geoScope: input.geoScope ?? existing.geoScope,
        outputKind: input.outputKind ?? existing.outputKind,
        astJson: input.astJson ?? existing.astJson,
      });
      await assertOpendataLiveProbe({
        mapVersion: input.mapVersion ?? existing.mapVersion,
        sourceAdapter: input.sourceAdapter ?? existing.sourceAdapter,
        sourceUrl: input.sourceUrl ?? existing.sourceUrl,
        rowsPath: input.rowsPath ?? existing.rowsPath,
        astJson: input.astJson ?? existing.astJson,
        chartType: input.chartType ?? existing.chartType,
        outputKind: input.outputKind ?? existing.outputKind,
        fetchImpl: this.fetchImpl,
      });
    }
    if (input.providerId !== undefined) {
      const provider = await this.repo.findProviderById(input.providerId);
      if (!provider) {
        throw new BadRequestError('VALIDATION_ERROR', 'Provider tidak ditemukan', [
          { field: 'provider_id', message: 'Pilih provider yang masih ada' },
        ]);
      }
    }
    const categoryId = await resolveOptionalCategoryId(this.repo, input.categoryId);
    const updated = await this.repo.updateStatistic({
      ...input,
      ...(categoryId !== undefined ? { categoryId } : {}),
    });
    if (!updated) {
      throw new NotFoundError('STATISTIC_NOT_FOUND', 'Statistik tidak ditemukan');
    }
    return updated;
  }
}

export class ListAllStatisticsUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  execute() {
    return this.repo.listAllStatistics();
  }
}

export class SetStatisticEnabledUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(id: string, enabled: boolean) {
    const updated = await this.repo.updateStatistic({ id, enabled });
    if (!updated) {
      throw new NotFoundError('STATISTIC_NOT_FOUND', 'Statistik tidak ditemukan');
    }
    return updated;
  }
}

export type { StatisticChartType };
