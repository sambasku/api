import { z } from 'zod';

export const listActivityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).optional(),
  /**
   * #193: filter kategori chips feed beranda. `all` (default) = tanpa
   * filter, identik dengan permintaan tanpa param - klien lama (web)
   * tidak berubah perilaku.
   */
  category: z
    .enum([
      'all',
      'foryou',
      'correction',
      'explore',
      'announcement',
      'joined',
      'jinye',
    ])
    .default('all'),
  /**
   * #167: deprecated, no-op. Bearer sah → server selalu membuang baris milik
   * sendiri; tamu tetap feed publik penuh. Diterima (dan dinormalisasi ke
   * boolean) agar klien lama yang masih mengirim flag tidak 400.
   *
   * Bentuk union (bukan `z.coerce.boolean()`) mengikuti
   * `contribution.validator.ts`: `Boolean("false") === true` akan membaca
   * `?exclude_self=false` sebagai true.
   */
  exclude_self: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
});

export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;

const activityActorSchema = z
  .object({
    username: z.string().nullable(),
    display_name: z.string().nullable(),
    avatar_url: z.string().nullable(),
    is_verifier: z.boolean(),
    is_sponsor: z.boolean(),
    sponsor_tier: z
      .enum(['perak', 'emas', 'intan', 'mustika'])
      .nullable(),
    displayed_role_badge: z
      .enum(['sponsor', 'verifier', 'mitra'])
      .nullable(),
  })
  .nullable();

const activityTargetSchema = z
  .object({
    type: z.string(),
    id: z.string(),
    /** #144: arah search-miss untuk prefill form usul (null = kind lain). */
    direction: z.enum(['lemma', 'translation']).nullable().optional(),
    /** #166: status kata target (usulan belum tayang = pending_review). */
    status: z.enum(['published', 'pending_review']).nullable().optional(),
  })
  .nullable();

export const activityItemSchema = z.object({
  id: z.string(),
  kind: z.enum([
    'word',
    'comment',
    'vote',
    'discussion',
    'word_image',
    'word_audio',
    'pronunciation',
    'example',
    'search_miss',
    'welcome',
    'card_share',
    'suggestion',
    'contribution',
    'place_listing',
    'event',
    'avatar_update',
  ]),
  created_at: z.string(),
  actor: activityActorSchema,
  body: z.string(),
  subtitle: z.string().nullable(),
  target: activityTargetSchema,
  /** Chip Rekomendasi saja: trending_viewed | trending_commented | trending_searched | new. */
  reason: z.string().nullable().optional(),
});

export const updateActivityVisibilityBodySchema = z.object({
  visibility: z.enum(['public', 'owner_only']),
});

export type UpdateActivityVisibilityBody = z.infer<
  typeof updateActivityVisibilityBodySchema
>;

export const updateActivityVisibilityResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    id: z.string(),
    visibility: z.enum(['public', 'owner_only']),
  }),
});

export const recordCardShareResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ recorded: z.boolean() }),
});

export const shareWordCardToFeedResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    image_url: z.string().url(),
    recorded: z.boolean(),
  }),
});

export const listActivityResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(activityItemSchema),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});
