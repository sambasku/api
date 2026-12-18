import { z } from 'zod';

export const hubSearchQuerySchema = z.object({
  q: z.string().max(200).optional().default(''),
  kinds: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(30).optional(),
});

export type HubSearchQueryBody = z.infer<typeof hubSearchQuerySchema>;

export const hubSearchItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('hashtag'),
    id: z.string(),
    tag: z.string(),
  }),
  z.object({
    kind: z.literal('user'),
    id: z.string(),
    username: z.string(),
    display_name: z.string(),
    avatar_url: z.string().nullable(),
  }),
  z.object({
    kind: z.literal('word'),
    id: z.string(),
    lemma: z.string(),
  }),
  z.object({
    kind: z.literal('content'),
    source_kind: z.string(),
    id: z.string(),
    preview: z.string(),
    created_at: z.string(),
  }),
  z.object({
    kind: z.literal('explore'),
    source_kind: z.string(),
    id: z.string(),
    preview: z.string(),
    slug: z.string().nullable(),
    created_at: z.string(),
  }),
]);

export const hubSearchResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    q: z.string(),
    kinds: z.array(z.string()),
    items: z.array(hubSearchItemSchema),
  }),
});
