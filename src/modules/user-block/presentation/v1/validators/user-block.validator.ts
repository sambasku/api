import { z } from 'zod';
import { opaqueId } from '@/shared/validation/id';

export const blockUserBodySchema = z.object({
  user_id: opaqueId,
});

export type BlockUserBody = z.infer<typeof blockUserBodySchema>;

export const listMyBlocksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: opaqueId.optional(),
});

export type ListMyBlocksQuery = z.infer<typeof listMyBlocksQuerySchema>;

export const blockedUserIdParamSchema = z.object({
  userId: opaqueId,
});

export const userBlockItemSchema = z.object({
  user_id: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  created_at: z.string(),
});

export const userBlockListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(userBlockItemSchema),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const userBlockMutationResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    user_id: z.string(),
    created_at: z.string(),
  }),
});
