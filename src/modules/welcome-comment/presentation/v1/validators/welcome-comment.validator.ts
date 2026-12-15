import { z } from 'zod';
import { opaqueId } from '@/shared/validation/id';
import { entityCommentWireSchema } from '@/shared/comment/entity-comment-response.schema';
import { publicProfileParamsSchema } from '@/modules/user/presentation/v1/validators/public-profile.validator';

export const welcomeUsernameParamsSchema = publicProfileParamsSchema;

export const welcomeCommentsQuerySchema = z.object({
  cursor: opaqueId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

/** Teks dan/atau stiker; tanpa foto (v1 sapaan). */
export const createWelcomeCommentBodySchema = z
  .object({
    body: z
      .string({ error: 'Sapaan tidak valid' })
      .trim()
      .max(1000, 'Sapaan maksimal 1000 karakter')
      .optional()
      .default(''),
    sticker_id: z
      .string({ error: 'Stiker tidak valid' })
      .trim()
      .min(1, 'Stiker tidak valid')
      .max(64, 'Stiker tidak valid')
      .nullish(),
    parent_id: z
      .string({ error: 'Parent sapaan tidak valid' })
      .trim()
      .min(1, 'Parent sapaan tidak valid')
      .max(64, 'Parent sapaan tidak valid')
      .nullish(),
  })
  .superRefine((val, ctx) => {
    const hasBody = (val.body?.trim().length ?? 0) > 0;
    const hasSticker = Boolean(val.sticker_id?.trim());
    if (!hasBody && !hasSticker) {
      ctx.addIssue({
        code: 'custom',
        path: ['body'],
        message: 'Sapaan atau stiker wajib diisi',
      });
    }
  });

export const updateWelcomeCommentBodySchema = z.object({
  body: z
    .string({ error: 'Sapaan wajib diisi' })
    .trim()
    .min(1, 'Sapaan wajib diisi')
    .max(1000, 'Sapaan maksimal 1000 karakter'),
});

export const welcomeCommentIdParamSchema = z.object({
  id: opaqueId,
});

export const welcomeCommentResponseSchema = entityCommentWireSchema.extend({
  id: opaqueId,
  joined_user_id: opaqueId,
});
