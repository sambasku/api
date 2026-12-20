import { z } from 'zod';

export const uploadPublicImageQuerySchema = z.object({
  purpose: z
    .enum([
      'word',
      'campaign',
      'place',
      'event',
      'usaha',
      'culinary',
      'encyclopedia',
      'layanan',
      'baleho',
      'sticker',
      'community',
      'karya',
      'jinye',
      'bekesah',
      'tujuman',
      'word_card',
      'achievement',
    ])
    .default('word'),
});

export const uploadPublicImageResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    url: z.string().url(),
    provider: z.string(),
    provider_file_id: z.string(),
    sha: z.string(),
  }),
});
