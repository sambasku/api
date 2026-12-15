import { z } from 'zod';

const chartTypeSchema = z.enum(['line', 'bar_vertical', 'bar_horizontal', 'pie']);

export const statisticSlugParamSchema = z.object({
  slug: z.string().min(1).max(120),
});

export const statisticIdParamSchema = z.object({
  id: z.string().min(26).max(26),
});

export const providerIdParamSchema = z.object({
  id: z.string().min(26).max(26),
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
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug huruf kecil dan hyphen'),
  provider_id: z.string().min(26).max(26),
  enabled: z.boolean().optional(),
  chart_type: chartTypeSchema,
  map_version: z.number().int().min(1).max(100).optional(),
  source_adapter: z.literal('opendata_sambas_json_v1'),
  source_url: z.string().url().max(1000),
  rows_path: z.literal('data').optional(),
  metadata_title: z.string().min(1).max(500),
  title_template: z.string().min(1).max(500),
  ast_json: z.string().min(2).max(50_000),
});

export const updateStatisticBodySchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug huruf kecil dan hyphen')
    .optional(),
  provider_id: z.string().min(26).max(26).optional(),
  enabled: z.boolean().optional(),
  chart_type: chartTypeSchema.optional(),
  map_version: z.number().int().min(1).max(100).optional(),
  source_adapter: z.literal('opendata_sambas_json_v1').optional(),
  source_url: z.string().url().max(1000).optional(),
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

export const statisticListItemSchema = z.object({
  slug: z.string(),
  chart_type: chartTypeSchema,
  map_version: z.number(),
  metadata_title: z.string(),
  title_template: z.string(),
  provider: providerWireSchema,
});

export const statisticListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(statisticListItemSchema),
  }),
});

export const statisticDetailEnabledSchema = z.object({
  enabled: z.literal(true),
  slug: z.string(),
  map_version: z.number(),
  chart_type: chartTypeSchema,
  metadata_title: z.string(),
  title_template: z.string(),
  provider: providerWireSchema,
  ast: z.record(z.string(), z.unknown()),
  rows: z.array(z.record(z.string(), z.unknown())),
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
  enabled: z.boolean(),
  chart_type: chartTypeSchema,
  map_version: z.number(),
  source_adapter: z.string(),
  source_url: z.string(),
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
