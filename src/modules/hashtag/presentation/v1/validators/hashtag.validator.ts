import { z } from 'zod';

export const hashtagTagParamSchema = z.object({
  tag: z.string().min(1).max(64),
});

export const hashtagTimelineQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
  cursor: z.string().min(1).max(200).optional(),
});

export type HashtagTimelineQueryBody = z.infer<typeof hashtagTimelineQuerySchema>;

export const hashtagTrendingQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export type HashtagTrendingQueryBody = z.infer<typeof hashtagTrendingQuerySchema>;

export const hashtagTrendingItemSchema = z.object({
  tag: z.string(),
  recent_authors: z.number().int(),
});

export const hashtagTrendingResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(hashtagTrendingItemSchema),
  }),
});

export const hashtagTimelineItemSchema = z.object({
  kind: z.string(),
  id: z.string(),
  created_at: z.string(),
  author: z.object({
    id: z.string(),
    username: z.string(),
    display_name: z.string(),
    avatar_url: z.string().nullable(),
  }),
});

export const hashtagTimelineResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    tag: z.string(),
    items: z.array(hashtagTimelineItemSchema),
    next_cursor: z.string().nullable(),
  }),
});
