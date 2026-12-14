import { z } from 'zod';
import { SPONSORSHIP_TIERS } from '@/shared/database/drizzle/schema/sponsorships.schema';
import { entityCommentWireSchema } from '@/shared/comment/entity-comment-response.schema';
import {
  CONTENT_LINK_CAP,
  contentLinkRefSchema,
} from '@/modules/content-link/presentation/content-link-ref.schema';
import { EXPLORE_MARKDOWN_MAX } from '@/shared/markdown/markdown.utils';
import { opaqueId } from '@/shared/validation/id';

export const usahaCategorySchema = z
  .string()
  .min(1)
  .max(64)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Kategori harus slug di tabel usaha_categories',
  );

export const usahaPublishStatusSchema = z.enum([
  'draft',
  'published',
  'archived',
  'restricted',
]);
export const usahaOperationalStatusSchema = z.enum([
  'unknown',
  'open',
  'temporarily_closed',
  'permanently_closed',
]);
export const usahaKindSchema = z.enum(['product', 'service', 'both']);

function optionalCoord(schema: z.ZodNumber) {
  return z.preprocess(
    (value) =>
      value === '' || value === null || value === undefined ? undefined : value,
    schema.optional(),
  );
}

const geoLat = optionalCoord(z.number().min(-90).max(90));
const geoLng = optionalCoord(z.number().min(-180).max(180));

const itemFields = {
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).nullable().optional(),
  /** Teks bebas: kosong = belum dicantumkan (bukan gratis). */
  price_text: z.string().max(120).nullable().optional(),
  image_url: z.string().url().startsWith('https://').nullable().optional(),
};

export const usahaItemBodySchema = z.object(itemFields).strict();

// Field body usaha. Dipisah dari refinement supaya `.partial()` legal.
const usahaBodyFields = {
  id: z.string().min(1).max(64).optional(),
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug hanya huruf kecil, angka, hyphen'),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(EXPLORE_MARKDOWN_MAX).nullable().optional(),
  category_id: usahaCategorySchema.nullable().optional(),
  kind: usahaKindSchema.optional(),
  region_id: z.string().max(64).nullable().optional(),
  village_id: z.string().max(64).nullable().optional(),
  address_text: z.string().max(500).nullable().optional(),
  lat: geoLat,
  lng: geoLng,
  maps_url: z.string().url().startsWith('https://').nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  whatsapp: z.string().max(40).nullable().optional(),
  website: z.string().url().startsWith('https://').nullable().optional(),
  social_url: z.string().url().startsWith('https://').nullable().optional(),
  cover_url: z.string().url().startsWith('https://').nullable().optional(),
  publish_status: usahaPublishStatusSchema.optional(),
  operational_status: usahaOperationalStatusSchema.optional(),
  related: z.array(contentLinkRefSchema).max(CONTENT_LINK_CAP).optional(),
};

export const createUsahaBodySchema = z.object(usahaBodyFields).strict();

export const updateUsahaBodySchema = z
  .object(usahaBodyFields)
  .partial()
  .omit({ id: true })
  .strict();

export const listUsahasQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
  before: z.string().min(1).max(64).optional(),
  category_id: usahaCategorySchema.optional(),
  region_id: z.string().max(120).optional(),
  village_id: z.string().max(120).optional(),
  kind: usahaKindSchema.optional(),
  operational_status: usahaOperationalStatusSchema.optional(),
  q: z.string().max(120).optional(),
  status: usahaPublishStatusSchema.optional(),
});

export const usahaCategoryRefSchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const usahaVillageRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string().nullable(),
});

export const usahaRegionRefSchema = usahaVillageRefSchema;

export const usahaAuthorRefSchema = z.object({
  id: z.string(),
  username: z.string(),
  display_name: z.string(),
});

export const usahaItemResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  price_text: z.string().nullable(),
  image_url: z.string().nullable(),
  sort_order: z.number(),
});

export const usahaResponseSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  category_id: z.string().nullable(),
  category: usahaCategoryRefSchema.nullable(),
  kind: usahaKindSchema,
  region_id: z.string().nullable(),
  region: usahaRegionRefSchema.nullable(),
  village_id: z.string().nullable(),
  village: usahaVillageRefSchema.nullable(),
  address_text: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  maps_url: z.string().nullable(),
  phone: z.string().nullable(),
  whatsapp: z.string().nullable(),
  website: z.string().nullable(),
  social_url: z.string().nullable(),
  cover_url: z.string().nullable(),
  sponsor_tier: z.enum(SPONSORSHIP_TIERS).nullable(),
  publish_status: usahaPublishStatusSchema,
  operational_status: usahaOperationalStatusSchema,
  restricted_reason: z.string().nullable(),
  restricted_at: z.string().nullable(),
  manager_id: z.string().nullable(),
  author_id: z.string().nullable(),
  author: usahaAuthorRefSchema.nullable(),
  manager: usahaAuthorRefSchema.nullable().optional(),
  published_at: z.string().nullable(),
  visit_count: z.number().int().nonnegative(),
  viewer_visited: z.boolean(),
  created_at: z.string(),
  updated_at: z.string().nullable(),
  items: z.array(usahaItemResponseSchema).optional(),
});

export const listUsahasResponseSchema = z.object({
  items: z.array(usahaResponseSchema),
  next_cursor: z.string().nullable(),
});

export const usahaCategoryListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(usahaCategoryRefSchema),
  }),
});

export const restrictUsahaBodySchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const duplicateQuerySchema = z.object({
  usaha_id: z.string().min(1).max(64).optional(),
});

// ---------------------------------------------------------------- komentar

export const usahaCommentsQuerySchema = z.object({
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export { entityCommentBodySchema as createUsahaCommentBodySchema } from '@/shared/comment/entity-comment-body.schema';

export const updateUsahaCommentBodySchema = z.object({
  body: z
    .string({ error: 'Komentar wajib diisi' })
    .trim()
    .min(1, 'Komentar wajib diisi')
    .max(1000, 'Komentar maksimal 1000 karakter'),
});

export const usahaCommentResponseSchema = entityCommentWireSchema.extend({
  id: opaqueId,
  usaha_id: z.string(),
});
