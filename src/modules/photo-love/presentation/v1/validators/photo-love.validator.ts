import { z } from 'zod';
import { PHOTO_COMMENT_KINDS } from '@/shared/database/drizzle/schema/photo-comments.schema';

export const photoLoveKindSchema = z.enum(PHOTO_COMMENT_KINDS);

export const photoLoveParamsSchema = z.object({
  kind: photoLoveKindSchema,
  ref: z.string().min(1).max(80),
});

export const photoLoveCountsQuerySchema = z.object({
  kind: photoLoveKindSchema,
  refs: z
    .string()
    .min(1)
    .max(2400)
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().min(1).max(80)).min(1).max(50)),
});

export const photoLoveStateSchema = z.object({
  count: z.number().int().nonnegative(),
  loved_by_me: z.boolean(),
});
