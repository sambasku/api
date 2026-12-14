import { z } from 'zod';
import {
  CONTENT_LINK_CAP,
  CONTENT_LINK_KINDS,
} from '../domain/content-link';

export { CONTENT_LINK_CAP, CONTENT_LINK_KINDS };

/** Ref tautan undirected untuk body admin/console (`related[]`). */
export const contentLinkRefSchema = z
  .object({
    kind: z.enum(CONTENT_LINK_KINDS),
    slug: z.string().trim().min(1).max(120).optional(),
    id: z.string().trim().min(1).max(40).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.slug && !data.id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'related wajib punya slug atau id',
      });
    }
  });

export const contentRelatedBodySchema = z
  .array(contentLinkRefSchema)
  .max(CONTENT_LINK_CAP)
  .optional()
  .default([]);
