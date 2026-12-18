import { z } from 'zod';
import { BEKESAH_BODY_MAX, BEKESAH_LABEL_MAX } from '../../../domain/entities/bekesah.entity';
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
  created_at: z.string(),
  updated_at: z.string().nullable(),
});

const pageMeta = z.object({
  limit: z.number().int(),
  next_cursor: z.string().nullable(),
  has_more: z.boolean(),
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
