import { z } from 'zod';
import { BEKESAH_REACTION_KINDS } from '@/shared/database/drizzle/schema/bekesah-reactions.schema';
import { BEKESAH_BODY_MAX, BEKESAH_COMMENT_MAX, BEKESAH_LABEL_MAX } from '../../../domain/entities/bekesah.entity';
import { opaqueId } from '@/shared/validation/id';

export const bekesahIdParamsSchema = z.object({
  id: opaqueId,
});

export const bekesahUsernameParamsSchema = z.object({
  username: z.string().trim().min(1).max(100),
});

export const bekesahListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export type BekesahListQuery = z.infer<typeof bekesahListQuerySchema>;

export const createBekesahBodySchema = z.object({
  body_markdown: z
    .string()
    .max(BEKESAH_BODY_MAX, `Teks maksimal ${BEKESAH_BODY_MAX} karakter.`)
    .optional(),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  location_label: z
    .string()
    .trim()
    .max(BEKESAH_LABEL_MAX, `Label lokasi maksimal ${BEKESAH_LABEL_MAX} karakter.`)
    .nullable()
    .optional(),
});

export type CreateBekesahBody = z.infer<typeof createBekesahBodySchema>;

export const bekesahCardSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  username: z.string(),
  display_name: z.string(),
  avatar_url: z.string().nullable(),
  body_markdown: z.string(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  location_label: z.string().nullable(),
  comment_count: z.number().int(),
  repost_count: z.number().int(),
  reaction_count: z.number().int(),
  repost_of_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string().nullable(),
});

export const bekesahCommentParamsSchema = z.object({
  id: opaqueId,
  commentId: opaqueId,
});

export const createBekesahCommentBodySchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Isi komentar dulu ya.')
    .max(BEKESAH_COMMENT_MAX, `Komentar maksimal ${BEKESAH_COMMENT_MAX} karakter.`),
});

export type CreateBekesahCommentBody = z.infer<typeof createBekesahCommentBodySchema>;

export const bekesahCommentSchema = z.object({
  id: z.string(),
  bekesah_id: z.string(),
  user_id: z.string(),
  username: z.string(),
  display_name: z.string(),
  avatar_url: z.string().nullable(),
  body: z.string(),
  created_at: z.string(),
  updated_at: z.string().nullable(),
});

const pageMeta = z.object({
  limit: z.number().int(),
  next_cursor: z.string().nullable(),
  has_more: z.boolean(),
});

export const bekesahCommentResponseSchema = z.object({
  success: z.literal(true),
  data: bekesahCommentSchema,
});

export const bekesahCommentListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(bekesahCommentSchema),
  meta: pageMeta,
});

export const bekesahCommentDeleteResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    id: z.string(),
    status: z.literal('deleted_by_author'),
  }),
});

export const bekesahReactionKindSchema = z.enum(BEKESAH_REACTION_KINDS);

export const putBekesahReactionBodySchema = z.object({
  kind: bekesahReactionKindSchema,
});

export type PutBekesahReactionBody = z.infer<typeof putBekesahReactionBodySchema>;

export const bekesahReactionSummarySchema = z.object({
  counts_by_kind: z.record(z.string(), z.number().int()),
  total: z.number().int(),
  my_kind: bekesahReactionKindSchema.nullable(),
});

export const bekesahReactionSummaryResponseSchema = z.object({
  success: z.literal(true),
  data: bekesahReactionSummarySchema,
});

export const bekesahRepostOkResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ ok: z.literal(true) }),
});

export const bekesahCardResponseSchema = z.object({
  success: z.literal(true),
  data: bekesahCardSchema,
});

export const bekesahListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(bekesahCardSchema),
  meta: pageMeta,
});

export const bekesahDeleteResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    id: z.string(),
    status: z.literal('deleted_by_author'),
  }),
});
