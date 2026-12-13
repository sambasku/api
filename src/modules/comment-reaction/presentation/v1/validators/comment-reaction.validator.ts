import { z } from 'zod';
import {
  COMMENT_REACTION_KINDS,
  COMMENT_REACTION_TARGET_TYPES,
} from '@/shared/database/drizzle/schema/comment-reactions.schema';
import { opaqueId } from '@/shared/validation/id';

export const commentReactionKindSchema = z.enum(COMMENT_REACTION_KINDS);
export type CommentReactionKindBody = z.infer<typeof commentReactionKindSchema>;

export const commentReactionTargetTypeSchema = z.enum(
  COMMENT_REACTION_TARGET_TYPES,
);

export const commentReactionParamsSchema = z.object({
  targetType: commentReactionTargetTypeSchema,
  id: opaqueId,
});
export type CommentReactionParams = z.infer<typeof commentReactionParamsSchema>;

/** Batch: `targets=comment:id1,place_comment:id2` (max 50). */
export const batchCommentReactionQuerySchema = z.object({
  targets: z
    .string()
    .trim()
    .min(3)
    .max(4000)
    .transform((raw, ctx) => {
      const parts = raw
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length === 0 || parts.length > 50) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'targets wajib 1-50 item',
        });
        return z.NEVER;
      }
      const out: Array<{
        targetType: (typeof COMMENT_REACTION_TARGET_TYPES)[number];
        targetId: string;
      }> = [];
      for (const part of parts) {
        const sep = part.indexOf(':');
        if (sep <= 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Format targets: type:id,type:id',
          });
          return z.NEVER;
        }
        const targetType = part.slice(0, sep);
        const targetId = part.slice(sep + 1);
        const parsedType = commentReactionTargetTypeSchema.safeParse(targetType);
        const parsedId = opaqueId.safeParse(targetId);
        if (!parsedType.success || !parsedId.success) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'targets tidak valid',
          });
          return z.NEVER;
        }
        out.push({ targetType: parsedType.data, targetId: parsedId.data });
      }
      return out;
    }),
});
export type BatchCommentReactionQuery = z.infer<
  typeof batchCommentReactionQuerySchema
>;

export const batchCommentReactionResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(
    z.object({
      target_type: commentReactionTargetTypeSchema,
      target_id: z.string(),
      counts_by_kind: z.record(z.string(), z.number().int()),
      total: z.number().int(),
      my_kind: commentReactionKindSchema.nullable(),
    }),
  ),
});

export const commentReactionSummaryWireSchema = z.object({
  counts_by_kind: z.record(z.string(), z.number().int()),
  total: z.number().int(),
  my_kind: commentReactionKindSchema.nullable(),
});

export const putCommentReactionBodySchema = z.object({
  kind: commentReactionKindSchema,
});
export type PutCommentReactionBody = z.infer<
  typeof putCommentReactionBodySchema
>;

export const listCommentReactorsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
  kind: commentReactionKindSchema.optional(),
});
export type ListCommentReactorsQuery = z.infer<
  typeof listCommentReactorsQuerySchema
>;

export const commentReactionSummaryResponseSchema = z.object({
  success: z.literal(true),
  data: commentReactionSummaryWireSchema,
});

export const commentReactorListResponseSchema = z.object({
  data: z.array(
    z.object({
      user_id: z.string(),
      username: z.string().nullable(),
      display_name: z.string().nullable(),
      avatar_url: z.string().nullable(),
      kind: commentReactionKindSchema,
      reacted_at: z.string(),
    }),
  ),
  meta: z.object({
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});
