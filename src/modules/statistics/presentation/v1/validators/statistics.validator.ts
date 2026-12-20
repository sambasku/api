import { z } from 'zod';

const chartTypeSchema = z.enum(['line', 'bar_vertical', 'bar_horizontal', 'pie']);
const geoScopeSchema = z.enum(['kabupaten', 'kecamatan', 'desa']);
const outputKindSchema = z.enum(['chart', 'table', 'image', 'url', 'text', 'markdown']);
const sourceAdapterSchema = z.enum(['opendata_sambas_json_v1', 'ast_inline_v2']);

export const statisticSlugParamSchema = z.object({
  slug: z.string().min(1).max(120),
});

export const statisticIdParamSchema = z.object({
  id: z.string().min(26).max(26),
});

export const providerIdParamSchema = z.object({
  id: z.string().min(26).max(26),
});

export const categoryIdParamSchema = z.object({
  id: z.string().min(26).max(26),
});

export const createCategoryBodySchema = z.object({
  slug: z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  label: z.string().min(1).max(120),
  sort_order: z.number().int().min(0).max(9999).optional(),
});

export const updateCategoryBodySchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional(),
  label: z.string().min(1).max(120).optional(),
  sort_order: z.number().int().min(0).max(9999).optional(),
});

export const createProviderBodySchema = z.object({
  name: z.string().min(1).max(200),
  url: z.string().url().max(500),
  logo_url: z.string().url().max(500).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
});

export const updateProviderBodySchema = z.object({
  name: z.string().min(1).max(200).optional(),
  url: z.string().url().max(500).optional(),
  logo_url: z.string().url().max(500).nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
});

export const createStatisticBodySchema = z.object({
  provider_id: z.string().min(26).max(26),
  category_id: z.string().min(26).max(26).nullable().optional(),
  enabled: z.boolean().optional(),
  geo_scope: geoScopeSchema,
  output_kind: outputKindSchema,
  chart_type: chartTypeSchema,
  map_version: z.number().int().min(1).max(100).optional(),
  source_adapter: sourceAdapterSchema,
  source_url: z.union([z.string().url().max(1000), z.literal('')]).optional(),
  source_page_url: z.union([z.string().url().max(1000), z.literal('')]).optional(),
  rows_path: z.literal('data').optional(),
  metadata_title: z.string().min(1).max(500),
  title_template: z.string().min(1).max(500),
  ast_json: z.string().min(2).max(50_000),
});

export const updateStatisticBodySchema = z.object({
  provider_id: z.string().min(26).max(26).optional(),
  category_id: z.string().min(26).max(26).nullable().optional(),
  enabled: z.boolean().optional(),
  geo_scope: geoScopeSchema.optional(),
  output_kind: outputKindSchema.optional(),
  chart_type: chartTypeSchema.optional(),
  map_version: z.number().int().min(1).max(100).optional(),
  source_adapter: sourceAdapterSchema.optional(),
  source_url: z.union([z.string().url().max(1000), z.literal('')]).optional(),
  source_page_url: z.union([z.string().url().max(1000), z.literal('')]).optional(),
  rows_path: z.literal('data').optional(),
  metadata_title: z.string().min(1).max(500).optional(),
  title_template: z.string().min(1).max(500).optional(),
  ast_json: z.string().min(2).max(50_000).optional(),
});

export const setEnabledBodySchema = z.object({
  enabled: z.boolean(),
});

const providerWireSchema = z.object({
  name: z.string(),
  url: z.string(),
  logo_url: z.string().nullable(),
  description: z.string().nullable(),
});

const categoryRefWireSchema = z
  .object({
    slug: z.string(),
    label: z.string(),
  })
  .nullable();

export const statisticCategoryFacetSchema = z.object({
  slug: z.string(),
  label: z.string(),
  count: z.number().int().nonnegative(),
});

export const statisticCategoryListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(statisticCategoryFacetSchema),
  }),
});

const adminCategoryItemSchema = z.object({
  id: z.string(),
  slug: z.string(),
  label: z.string(),
  sort_order: z.number(),
  created_at: z.number(),
  updated_at: z.number().nullable(),
});

export const adminCategoryListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ items: z.array(adminCategoryItemSchema) }),
});

export const adminCategoryItemResponseSchema = z.object({
  success: z.literal(true),
  data: adminCategoryItemSchema,
});

export const statisticListItemSchema = z.object({
  slug: z.string(),
  geo_scope: geoScopeSchema,
  output_kind: outputKindSchema,
  chart_type: chartTypeSchema,
  map_version: z.number(),
  metadata_title: z.string(),
  title_template: z.string(),
  category: categoryRefWireSchema,
  provider: providerWireSchema,
});

export const statisticListQuerySchema = z.object({
  geo_scope: geoScopeSchema.optional(),
  category: z.string().max(80).optional(),
  q: z.string().max(120).optional(),
  before: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const statisticListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(statisticListItemSchema),
    next_cursor: z.string().nullable(),
  }),
});

export const statisticDetailQuerySchema = z
  .object({})
  .catchall(z.string().optional());

export const statisticDetailEnabledSchema = z.object({
  enabled: z.literal(true),
  slug: z.string(),
  map_version: z.number(),
  geo_scope: geoScopeSchema,
  output_kind: outputKindSchema,
  chart_type: chartTypeSchema,
  metadata_title: z.string(),
  title_template: z.string(),
  origin_url: z.string().nullable(),
  category: categoryRefWireSchema,
  provider: providerWireSchema,
  ast: z.record(z.string(), z.unknown()),
  rows: z.array(z.record(z.string(), z.unknown())),
  active_filters: z.record(z.string(), z.string()).default({}),
  filter_options: z.record(z.string(), z.array(z.string())).default({}),
});

export const statisticDetailDisabledSchema = z.object({
  enabled: z.literal(false),
  slug: z.string(),
  reason: z.enum([
    'DISABLED',
    'ADAPTER_UNSUPPORTED',
    'MAP_VERSION_UNSUPPORTED',
    'AST_INVALID',
    'CONTRACT_BROKEN',
    'UPSTREAM_DOWN',
  ]),
});

export const statisticDetailResponseSchema = z.object({
  success: z.literal(true),
  data: z.union([statisticDetailEnabledSchema, statisticDetailDisabledSchema]),
});

export const providerItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  logo_url: z.string().nullable(),
  description: z.string().nullable(),
  created_at: z.number(),
  updated_at: z.number().nullable(),
});

export const providerListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ items: z.array(providerItemSchema) }),
});

export const providerItemResponseSchema = z.object({
  success: z.literal(true),
  data: providerItemSchema,
});

export const adminStatisticItemSchema = z.object({
  id: z.string(),
  slug: z.string(),
  provider_id: z.string(),
  category_id: z.string().nullable(),
  enabled: z.boolean(),
  geo_scope: geoScopeSchema,
  output_kind: outputKindSchema,
  chart_type: chartTypeSchema,
  map_version: z.number(),
  source_adapter: z.string(),
  source_url: z.string(),
  source_page_url: z.string(),
  rows_path: z.string(),
  metadata_title: z.string(),
  title_template: z.string(),
  ast_json: z.string(),
  created_at: z.number(),
  updated_at: z.number().nullable(),
  provider: providerWireSchema,
});

export const adminStatisticListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ items: z.array(adminStatisticItemSchema) }),
});

export const adminStatisticItemResponseSchema = z.object({
  success: z.literal(true),
  data: adminStatisticItemSchema.omit({ provider: true }).extend({
    provider_id: z.string(),
  }),
});
