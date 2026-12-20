import { z } from 'zod';

export const followUsernameParamsSchema = z.object({
  username: z.string().trim().min(1).max(100),
});

export const updateFollowNotifyBodySchema = z.object({
  notify_bekesah: z.boolean(),
});

export type UpdateFollowNotifyBody = z.infer<typeof updateFollowNotifyBodySchema>;

export const followListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(80).optional(),
});

export type FollowListQuery = z.infer<typeof followListQuerySchema>;

export const followListItemSchema = z.object({
  user_id: z.string(),
  username: z.string(),
  display_name: z.string(),
  avatar_url: z.string().nullable(),
  created_at: z.string(),
});

export const followListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(followListItemSchema),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const followMutationResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    user_id: z.string(),
    username: z.string(),
    notify_bekesah: z.boolean(),
    created_at: z.string(),
  }),
});

export const unfollowResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    username: z.string(),
  }),
});

export const updateFollowNotifyResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    username: z.string(),
    notify_bekesah: z.boolean(),
  }),
});
