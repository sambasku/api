import type { Context } from 'hono';
import type { z } from 'zod';
import type { AppVariables } from '@/shared/types';
import type {
  CreateDataProviderUseCase,
  CreateDataStatisticUseCase,
  ListAllStatisticsUseCase,
  ListDataProvidersUseCase,
  SetStatisticEnabledUseCase,
  UpdateDataProviderUseCase,
  UpdateDataStatisticUseCase,
} from '../../application/use-cases/admin-statistic.use-cases';
import type {
  CreateStatisticCategoryUseCase,
  DeleteStatisticCategoryUseCase,
  ListStatisticCategoriesUseCase,
  UpdateStatisticCategoryUseCase,
} from '../../application/use-cases/admin-statistic-category.use-cases';
import type {
  GetStatisticUseCase,
  ListEnabledStatisticCategoryFacetsUseCase,
  ListEnabledStatisticsUseCase,
} from '../../application/use-cases/get-statistic.use-case';
import type {
  DataProvider,
  DataStatistic,
  StatisticCategory,
  StatisticCategoryRef,
} from '../../domain/entities/statistic.entity';
import type {
  createProviderBodySchema,
  createStatisticBodySchema,
  setEnabledBodySchema,
  updateProviderBodySchema,
  updateStatisticBodySchema,
} from './validators/statistics.validator';

function serializeCategoryRef(c: StatisticCategoryRef | null) {
  return c ? { slug: c.slug, label: c.label } : null;
}

function serializeCategory(c: StatisticCategory) {
  return {
    id: c.id,
    slug: c.slug,
    label: c.label,
    sort_order: c.sortOrder,
    created_at: Math.floor(c.createdAt.getTime() / 1000),
    updated_at: c.updatedAt ? Math.floor(c.updatedAt.getTime() / 1000) : null,
  };
}

function serializeProvider(p: DataProvider) {
  return {
    id: p.id,
    name: p.name,
    url: p.url,
    logo_url: p.logoUrl,
    description: p.description,
    created_at: Math.floor(p.createdAt.getTime() / 1000),
    updated_at: p.updatedAt ? Math.floor(p.updatedAt.getTime() / 1000) : null,
  };
}

function serializeStatistic(s: DataStatistic) {
  return {
    id: s.id,
    slug: s.slug,
    provider_id: s.providerId,
    category_id: s.categoryId,
    enabled: s.enabled,
    geo_scope: s.geoScope,
    output_kind: s.outputKind,
    chart_type: s.chartType,
    map_version: s.mapVersion,
    source_adapter: s.sourceAdapter,
    source_url: s.sourceUrl,
    source_page_url: s.sourcePageUrl,
    rows_path: s.rowsPath,
    metadata_title: s.metadataTitle,
    title_template: s.titleTemplate,
    ast_json: s.astJson,
    created_at: Math.floor(s.createdAt.getTime() / 1000),
    updated_at: s.updatedAt ? Math.floor(s.updatedAt.getTime() / 1000) : null,
  };
}

export class StatisticsController {
  constructor(
    private readonly getUc: GetStatisticUseCase,
    private readonly listEnabledUc: ListEnabledStatisticsUseCase,
    private readonly listCategoryFacetsUc: ListEnabledStatisticCategoryFacetsUseCase,
    private readonly listCategoriesAdminUc: ListStatisticCategoriesUseCase,
    private readonly createCategoryUc: CreateStatisticCategoryUseCase,
    private readonly updateCategoryUc: UpdateStatisticCategoryUseCase,
    private readonly deleteCategoryUc: DeleteStatisticCategoryUseCase,
    private readonly createProviderUc: CreateDataProviderUseCase,
    private readonly updateProviderUc: UpdateDataProviderUseCase,
    private readonly listProvidersUc: ListDataProvidersUseCase,
    private readonly createStatisticUc: CreateDataStatisticUseCase,
    private readonly updateStatisticUc: UpdateDataStatisticUseCase,
    private readonly listAllUc: ListAllStatisticsUseCase,
    private readonly setEnabledUc: SetStatisticEnabledUseCase,
  ) {}

  listPublic(
    c: Context<{ Variables: AppVariables }>,
    query: {
      geo_scope?: 'kabupaten' | 'kecamatan' | 'desa';
      category?: string;
      q?: string;
      before?: string;
      limit: number;
    },
  ) {
    return this.listEnabledUc
      .execute({
        geoScope: query.geo_scope,
        categorySlug: query.category,
        q: query.q,
        before: query.before,
        limit: query.limit,
      })
      .then(({ items, nextCursor }) =>
      c.json({
        success: true as const,
        data: {
          next_cursor: nextCursor,
          items: items.map((s) => ({
            slug: s.slug,
            geo_scope: s.geoScope,
            output_kind: s.outputKind,
            chart_type: s.chartType,
            map_version: s.mapVersion,
            metadata_title: s.metadataTitle,
            title_template: s.titleTemplate,
            category: serializeCategoryRef(s.category),
            provider: {
              name: s.provider.name,
              url: s.provider.url,
              logo_url: s.provider.logoUrl,
              description: s.provider.description,
            },
          })),
        },
      }),
    );
  }

  listPublicCategories(c: Context<{ Variables: AppVariables }>) {
    return this.listCategoryFacetsUc.execute().then((items) =>
      c.json({
        success: true as const,
        data: { items },
      }),
    );
  }

  getBySlug(
    c: Context<{ Variables: AppVariables }>,
    slug: string,
    filterQuery: Record<string, string | undefined> = {},
  ) {
    return this.getUc.execute(slug, filterQuery).then((data) => {
      if (!data.enabled) {
        return c.json({
          success: true as const,
          data: {
            enabled: false as const,
            slug: data.slug,
            reason: data.reason,
          },
        });
      }
      return c.json({
        success: true as const,
        data: {
          enabled: true as const,
          slug: data.slug,
          map_version: data.mapVersion,
          geo_scope: data.geoScope,
          output_kind: data.outputKind,
          chart_type: data.chartType,
          metadata_title: data.metadataTitle,
          title_template: data.titleTemplate,
          origin_url: data.originUrl,
          category: serializeCategoryRef(data.category),
          provider: {
            name: data.provider.name,
            url: data.provider.url,
            logo_url: data.provider.logoUrl,
            description: data.provider.description,
          },
          ast: data.astWire,
          rows: data.rows,
          active_filters: data.activeFilters,
          filter_options: data.filterOptions,
        },
      });
    });
  }

  listCategoriesAdmin(c: Context<{ Variables: AppVariables }>) {
    return this.listCategoriesAdminUc.execute().then((items) =>
      c.json({
        success: true as const,
        data: { items: items.map(serializeCategory) },
      }),
    );
  }

  createCategory(
    c: Context<{ Variables: AppVariables }>,
    body: { slug: string; label: string; sort_order?: number },
  ) {
    return this.createCategoryUc
      .execute({ slug: body.slug, label: body.label, sortOrder: body.sort_order })
      .then((item) => c.json({ success: true as const, data: serializeCategory(item) }));
  }

  updateCategory(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: { slug?: string; label?: string; sort_order?: number },
  ) {
    return this.updateCategoryUc
      .execute({ id, slug: body.slug, label: body.label, sortOrder: body.sort_order })
      .then((item) => c.json({ success: true as const, data: serializeCategory(item) }));
  }

  deleteCategory(c: Context<{ Variables: AppVariables }>, id: string) {
    return this.deleteCategoryUc.execute(id).then(() =>
      c.json({ success: true as const, data: { ok: true as const } }),
    );
  }

  listProviders(c: Context<{ Variables: AppVariables }>) {
    return this.listProvidersUc.execute().then((items) =>
      c.json({
        success: true as const,
        data: { items: items.map(serializeProvider) },
      }),
    );
  }

  createProvider(
    c: Context<{ Variables: AppVariables }>,
    body: z.infer<typeof createProviderBodySchema>,
  ) {
    return this.createProviderUc
      .execute({
        name: body.name,
        url: body.url,
        logoUrl: body.logo_url ?? null,
        description: body.description ?? null,
      })
      .then((p) => c.json({ success: true as const, data: serializeProvider(p) }));
  }

  updateProvider(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: z.infer<typeof updateProviderBodySchema>,
  ) {
    return this.updateProviderUc
      .execute({
        id,
        name: body.name,
        url: body.url,
        logoUrl: body.logo_url,
        description: body.description,
      })
      .then((p) => c.json({ success: true as const, data: serializeProvider(p) }));
  }

  listAdmin(c: Context<{ Variables: AppVariables }>) {
    return this.listAllUc.execute().then((items) =>
      c.json({
        success: true as const,
        data: {
          items: items.map((s) => ({
            ...serializeStatistic(s),
            provider: {
              name: s.provider.name,
              url: s.provider.url,
              logo_url: s.provider.logoUrl,
              description: s.provider.description,
            },
          })),
        },
      }),
    );
  }

  createStatistic(
    c: Context<{ Variables: AppVariables }>,
    body: z.infer<typeof createStatisticBodySchema>,
  ) {
    return this.createStatisticUc
      .execute({
        providerId: body.provider_id,
        categoryId: body.category_id,
        enabled: body.enabled,
        geoScope: body.geo_scope,
        outputKind: body.output_kind,
        chartType: body.chart_type,
        mapVersion: body.map_version,
        sourceAdapter: body.source_adapter,
        sourceUrl: body.source_url?.trim() ?? '',
        sourcePageUrl: body.source_page_url?.trim() ?? '',
        rowsPath: body.rows_path,
        metadataTitle: body.metadata_title,
        titleTemplate: body.title_template,
        astJson: body.ast_json,
      })
      .then((s) => c.json({ success: true as const, data: serializeStatistic(s) }));
  }

  updateStatistic(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: z.infer<typeof updateStatisticBodySchema>,
  ) {
    return this.updateStatisticUc
      .execute({
        id,
        providerId: body.provider_id,
        categoryId: body.category_id,
        enabled: body.enabled,
        geoScope: body.geo_scope,
        outputKind: body.output_kind,
        chartType: body.chart_type,
        mapVersion: body.map_version,
        sourceAdapter: body.source_adapter,
        sourceUrl:
          body.source_url !== undefined ? body.source_url.trim() : undefined,
        sourcePageUrl:
          body.source_page_url !== undefined ? body.source_page_url.trim() : undefined,
        rowsPath: body.rows_path,
        metadataTitle: body.metadata_title,
        titleTemplate: body.title_template,
        astJson: body.ast_json,
      })
      .then((s) => c.json({ success: true as const, data: serializeStatistic(s) }));
  }

  setEnabled(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: z.infer<typeof setEnabledBodySchema>,
  ) {
    return this.setEnabledUc
      .execute(id, body.enabled)
      .then((s) => c.json({ success: true as const, data: serializeStatistic(s) }));
  }
}
