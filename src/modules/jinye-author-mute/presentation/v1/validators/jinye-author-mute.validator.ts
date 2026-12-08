import { z } from 'zod';
import { opaqueId } from '@/shared/validation/id';

export const muteJinyeAuthorBodySchema = z.object({
  user_id: opaqueId,
});

export type MuteJinyeAuthorBody = z.infer<typeof muteJinyeAuthorBodySchema>;

export const listMyJinyeMutesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: opaqueId.optional(),
});

export type ListMyJinyeMutesQuery = z.infer<typeof listMyJinyeMutesQuerySchema>;

export const mutedUserIdParamSchema = z.object({
  userId: opaqueId,
});

export const jinyeAuthorMuteItemSchema = z.object({
  user_id: z.string(),
  username: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  created_at: z.string(),
});

export const jinyeAuthorMuteListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(jinyeAuthorMuteItemSchema),
  meta: z.object({
    limit: z.number().int(),
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});

export const jinyeAuthorMuteMutationResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    user_id: z.string(),
    created_at: z.string(),
  }),
});
