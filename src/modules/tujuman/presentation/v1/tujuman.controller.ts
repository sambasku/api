import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import { viewerKey } from '@/shared/http/viewer-key';
import type { z } from 'zod';
import type { PetakateUseCases } from '../../application/petakate.use-cases';
import type { petakateGuessBodySchema } from './validators/petakate.validator';

type GuessBody = z.infer<typeof petakateGuessBodySchema>;

export class PetakateController {
  constructor(private readonly uc: PetakateUseCases) {}

  async getToday(c: Context<{ Variables: AppVariables }>) {
    const data = await this.uc.getToday(viewerKey(c));
    return c.json({ success: true as const, data });
  }

  async getPractice(c: Context<{ Variables: AppVariables }>) {
    const data = await this.uc.getPractice(viewerKey(c));
    return c.json({ success: true as const, data });
  }

  async submitGuess(c: Context<{ Variables: AppVariables }>, body: GuessBody) {
    const data = await this.uc.submitGuess({
      puzzleId: body.puzzle_id,
      guess: body.guess,
      guessId: body.guess_id,
      viewerKey: viewerKey(c),
    });
    return c.json({ success: true as const, data });
  }
}