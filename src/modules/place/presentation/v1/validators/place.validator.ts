import { z } from "zod";
import {
  CONTENT_LINK_CAP,
  contentLinkRefSchema,
} from "@/modules/content-link/presentation/content-link-ref.schema";
import { entityCommentWireSchema } from '@/shared/comment/entity-comment-response.schema';
import { EXPLORE_MARKDOWN_MAX } from "@/shared/markdown/markdown.utils";
import { opaqueId } from "@/shared/validation/id";
import {
  SAMBAS_LAT_MAX,
  SAMBAS_LAT_MIN,
  SAMBAS_LNG_MAX,
  SAMBAS_LNG_MIN,
} from "@/shared/constants/sambas-bounds";

const placeCategorySchema = z
  .string()
  .min(1)
  .max(64)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Kategori harus slug di tabel place_categories",
  );
const placeTypeSchema = z.enum([
  "sejarah",
  "alam",
  "religi",
  "tirta",
  "agro",
  "bahari",
  "budaya",
]);
const placeStatusSchema = z.enum(["draft", "published", "archived"]);

const attributionSchema = z
  .object({
    name: z.string().min(1).max(200),
    provider: z.string().max(64).optional(),
    url: z.string().url().startsWith("https://").nullable().optional(),
    license: z.string().max(128).nullable().optional(),
    license_url: z.string().url().startsWith("https://").nullable().optional(),
    source: z.string().max(128).nullable().optional(),
    authorId: z.string().max(64).nullable().optional(),
  })
  .strict();

const imageSchema = z.object({
  url: z.string().url().startsWith("https://"),
  is_main: z.boolean().optional(),
  sort_order: z.number().int().min(0).optional(),
  attribution: attributionSchema.nullable().optional(),
});

const sourceSchema = z.object({
  name: z.string().min(1).max(300),
  type: z.string().min(1).max(64).default("other"),
  address: z.string().min(1).max(2000),
  license: z.string().max(200).nullable().optional(),
  license_url: z.string().url().startsWith("https://").nullable().optional(),
});

export const placeRelationSchema = contentLinkRefSchema;

function optionalCoord(schema: z.ZodNumber) {
  return z.preprocess(
    (value) =>
      value === "" || value === null || value === undefined ? undefined : value,
    schema.optional(),
  );
}

const sambasLat = optionalCoord(
  z.number().min(SAMBAS_LAT_MIN).max(SAMBAS_LAT_MAX),
);
const sambasLng = optionalCoord(
  z.number().min(SAMBAS_LNG_MIN).max(SAMBAS_LNG_MAX),
);

export const createPlaceBodySchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    slug: z
      .string()
      .min(1)
      .max(120)
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug hanya huruf kecil, angka, hyphen",
      ),
    name: z.string().min(1).max(200),
    category: placeCategorySchema,
    type: placeTypeSchema.nullable().optional(),
    lat: sambasLat,
    lng: sambasLng,
    maps_url: z.string().url().startsWith("https://").nullable().optional(),
    /** Deskripsi opsional (Markdown): place bisa disimpan tanpa deskripsi. */
    short_description: z.string().max(EXPLORE_MARKDOWN_MAX).optional(),
    region_id: z.string().max(64).nullable().optional(),
    village_id: z.string().max(64).nullable().optional(),
    hours: z.string().max(500).nullable().optional(),
    contact: z.string().max(500).nullable().optional(),
    author_id: z.string().max(64).nullable().optional(),
    sources: z.array(sourceSchema).max(20).optional(),
    related: z.array(placeRelationSchema).max(CONTENT_LINK_CAP).optional(),
    /** Nama sehari-hari untuk search (#451). Max 10; tiap max 80 karakter. */
    alternative_names: z
      .array(z.string().trim().min(1).max(80))
      .max(10)
      .optional(),
    images: z.array(imageSchema).optional(),
    status: placeStatusSchema.optional(),
  })
  .strict();

export const updatePlaceBodySchema = createPlaceBodySchema
  .partial()
  .omit({ id: true })
  .strict();

export const listPlacesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
  before: z.string().min(1).max(64).optional(),
  category: placeCategorySchema.optional(),
  type: placeTypeSchema.optional(),
  region_id: z.string().max(64).optional(),
  village_id: z.string().max(64).optional(),
  /** "1" = hanya place yang belum punya desa. */
  village_unset: z.literal("1").optional(),
  q: z.string().max(120).optional(),
  status: placeStatusSchema.optional(),
});

const placeImageResponseSchema = z.object({
  id: z.string(),
  url: z.string(),
  is_main: z.boolean(),
  sort_order: z.number(),
  attribution: z
    .object({
      name: z.string(),
      provider: z.string().optional(),
      url: z.string().nullable().optional(),
      license: z.string().nullable().optional(),
      license_url: z.string().nullable().optional(),
      source: z.string().nullable().optional(),
      authorId: z.string().nullable().optional(),
    })
    .nullable(),
});

export const placeItemResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    category: placeCategorySchema,
    type: placeTypeSchema.nullable(),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
    maps_url: z.string().nullable(),
    short_description: z.string(),
    region_id: z.string().nullable(),
    village_id: z.string().nullable(),
    hours: z.string().nullable(),
    contact: z.string().nullable(),
    author_id: z.string().nullable(),
    author: z
      .object({
        id: z.string(),
        username: z.string(),
        display_name: z.string(),
      })
      .nullable()
      .optional(),
    sources: z.array(
      z.object({
        name: z.string(),
        type: z.string(),
        address: z.string(),
        license: z.string().nullable().optional(),
        license_url: z.string().nullable().optional(),
      }),
    ),
    related: z.array(
      z.object({
        kind: z.string(),
        id: z.string().optional(),
        slug: z.string(),
        name: z.string().nullable(),
        title: z.string().nullable().optional(),
        category: z.string().nullable(),
        type: z.string().nullable(),
        cover_url: z.string().nullable(),
      }),
    ),
    image_count: z.number(),
    images: z.array(placeImageResponseSchema),
    alternative_names: z.array(z.string()),
    visit_count: z.number().int().nonnegative(),
    viewer_visited: z.boolean(),
    status: placeStatusSchema,
    created_at: z.number(),
    updated_at: z.number().nullable(),
  }),
});

export const placeListResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(placeItemResponseSchema.shape.data),
    next_cursor: z.string().nullable(),
  }),
});

// ---------------------------------------------------------------- komentar

export const placeCommentsQuerySchema = z.object({
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export { entityCommentBodySchema as createPlaceCommentBodySchema } from '@/shared/comment/entity-comment-body.schema';

export const updatePlaceCommentBodySchema = z.object({
  body: z
    .string({ error: "Komentar wajib diisi" })
    .trim()
    .min(1, "Komentar wajib diisi")
    .max(1000, "Komentar maksimal 1000 karakter"),
});

export const placeCommentResponseSchema = entityCommentWireSchema
  .extend({ id: opaqueId, place_id: z.string() });
