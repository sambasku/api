import { z } from 'zod';

export const appleLinkSchema = z.object({
  identity_token: z.string().min(1, 'Token Apple wajib diisi'),
});

export type AppleLinkBody = z.infer<typeof appleLinkSchema>;

export const appleLinkResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    provider: z.literal('apple'),
    linked_at: z.string(),
  }),
});

export const unlinkAppleResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    message: z.string(),
  }),
});