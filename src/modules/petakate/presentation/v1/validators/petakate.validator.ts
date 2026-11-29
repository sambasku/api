import { z } from 'zod';

export const petakateGuessBodySchema = z.object({
  puzzle_id: z.string().length(26),
  guess: z.string().min(1).max(40),
  guess_id: z.string().length(26),
});