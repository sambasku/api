import { BadRequestError, ConflictError, NotFoundError } from '@/shared/errors/app-error';
import { parseAstDocumentV1, type StatisticChartType } from '../../domain/ast';
import {
  geoScopeMatchesEntity,
  parseAstDocumentV2,
  type StatisticGeoEntity,
  type StatisticOutputKind,
} from '../../domain/ast-v2';
import type {
  CreateDataProviderInput,
  CreateDataStatisticInput,
  StatisticRepository,
  UpdateDataProviderInput,
  UpdateDataStatisticInput,
} from '../../domain/repositories/statistic.repository';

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
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: CreateDataStatisticInput) {
    assertStatisticContract({
      mapVersion: input.mapVersion,
      sourceAdapter: input.sourceAdapter,
      sourceUrl: input.sourceUrl,
      geoScope: input.geoScope,
      outputKind: input.outputKind,
      astJson: input.astJson,
    });
    const provider = await this.repo.findProviderById(input.providerId);
    if (!provider) {
      throw new BadRequestError('VALIDATION_ERROR', 'Provider tidak ditemukan', [
        { field: 'provider_id', message: 'Pilih provider yang masih ada' },
      ]);
    }
    const slug = await uniqueSlug(this.repo, input.metadataTitle);
    try {
      return await this.repo.createStatistic({ ...input, slug });
    } catch (e) {
      if (e instanceof ConflictError && e.errorCode === 'STATISTIC_SLUG_TAKEN') {
        return this.repo.createStatistic({
          ...input,
          slug: `${slugifyStatistic(input.metadataTitle)}-${Date.now()}`,
        });
      }
      throw e;
    }
  }
}

export class UpdateDataStatisticUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: UpdateDataStatisticInput) {
    const existing = await this.repo.findStatisticById(input.id);
    if (!existing) {
      throw new NotFoundError('STATISTIC_NOT_FOUND', 'Statistik tidak ditemukan');
    }
    if (
      input.astJson !== undefined ||
      input.mapVersion !== undefined ||
      input.sourceAdapter !== undefined ||
      input.geoScope !== undefined
    ) {
      assertStatisticContract({
        mapVersion: input.mapVersion ?? existing.mapVersion,
        sourceAdapter: input.sourceAdapter ?? existing.sourceAdapter,
        sourceUrl: input.sourceUrl ?? existing.sourceUrl,
        geoScope: input.geoScope ?? existing.geoScope,
        outputKind: input.outputKind ?? existing.outputKind,
        astJson: input.astJson ?? existing.astJson,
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
    const updated = await this.repo.updateStatistic(input);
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
