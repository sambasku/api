import { z } from 'zod';

const hexCellSchema = z.tuple([
  z.number().int().min(0).max(5),
  z.number().int().min(0).max(5),
]);

export const merangkaiStartBodySchema = z.object({
  mode: z.enum(['free', 'challenge']),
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