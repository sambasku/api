import { BadRequestError, NotFoundError } from '@/shared/errors/app-error';
import { parseAstDocumentV1, type StatisticChartType } from '../../domain/ast';
import type {
  CreateDataProviderInput,
  CreateDataStatisticInput,
  StatisticRepository,
  UpdateDataProviderInput,
  UpdateDataStatisticInput,
} from '../../domain/repositories/statistic.repository';

function assertAstJson(astJson: string): void {
  if (!parseAstDocumentV1(astJson)) {
    throw new BadRequestError(
      'AST_INVALID',
      'ast_json tidak sesuai map version 1. Lihat STATISTIC_AST_BOOK.md',
    );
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
    assertAstJson(input.astJson);
    const provider = await this.repo.findProviderById(input.providerId);
    if (!provider) {
      throw new BadRequestError('VALIDATION_ERROR', 'Provider tidak ditemukan', [
        { field: 'provider_id', message: 'Pilih provider yang masih ada' },
      ]);
    }
    if (input.sourceAdapter !== 'opendata_sambas_json_v1') {
      throw new BadRequestError('VALIDATION_ERROR', 'Adapter belum didukung', [
        { field: 'source_adapter', message: 'Pakai opendata_sambas_json_v1' },
      ]);
    }
    return this.repo.createStatistic(input);
  }
}

export class UpdateDataStatisticUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: UpdateDataStatisticInput) {
    if (input.astJson !== undefined) {
      assertAstJson(input.astJson);
    }
    if (input.providerId !== undefined) {
      const provider = await this.repo.findProviderById(input.providerId);
      if (!provider) {
        throw new BadRequestError('VALIDATION_ERROR', 'Provider tidak ditemukan', [
          { field: 'provider_id', message: 'Pilih provider yang masih ada' },
        ]);
      }
    }
    if (input.sourceAdapter !== undefined && input.sourceAdapter !== 'opendata_sambas_json_v1') {
      throw new BadRequestError('VALIDATION_ERROR', 'Adapter belum didukung', [
        { field: 'source_adapter', message: 'Pakai opendata_sambas_json_v1' },
      ]);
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
