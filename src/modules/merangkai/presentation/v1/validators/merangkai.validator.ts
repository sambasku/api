import { z } from 'zod';

const hexCellSchema = z.tuple([
  z.number().int().min(0).max(5),
  z.number().int().min(0).max(5),
]);

export const merangkaiStartBodySchema = z.object({
  mode: z.enum(['free', 'challenge', 'challenge_daily']),
});

export const merangkaiDailyLeaderboardQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format date harus YYYY-MM-DD')
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export const merangkaiSubmitBodySchema = z.object({
  submit_id: z.string().length(26),
  cells: z
    .array(hexCellSchema, {
      error: 'Pilih minimal satu hex.',
    })
    .min(1, 'Pilih minimal satu hex.')
    .max(8, 'Maksimal 8 huruf per kata.'),
});

export const merangkaiSessionParamsSchema = z.object({
  id: z.string().min(20).max(30),
});