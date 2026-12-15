import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import { viewerKey } from '@/shared/http/viewer-key';
import { BadRequestError } from '@/shared/errors/app-error';
import type { z } from 'zod';
import type { TujumanUseCases } from '../../application/tujuman.use-cases';
import type { ShareTujumanWinUseCase } from '../../application/share-tujuman-win.use-case';
import type { tujumanGuessBodySchema } from './validators/tujuman.validator';

type GuessBody = z.infer<typeof tujumanGuessBodySchema>;

const MAX_SHARE_IMAGE_BYTES = 5 * 1024 * 1024;

export class TujumanController {
  constructor(
    private readonly uc: TujumanUseCases,
    private readonly shareWinUc: ShareTujumanWinUseCase,
  ) {}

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

  async shareWin(c: Context<{ Variables: AppVariables }>) {
    const userId = c.get('user')?.user_id;
    if (!userId) {
      throw new BadRequestError('AUTH_REQUIRED', 'Masuk dulu untuk membagikan hasil.');
    }
    const contentLength = Number(c.req.header('content-length') ?? 0);
    if (contentLength > MAX_SHARE_IMAGE_BYTES + 1024 * 1024) {
      throw new BadRequestError('IMAGE_TOO_LARGE', 'File gambar terlalu besar (maks 5 MB)', [
        { field: 'file', message: 'Ukuran maksimal 5 MB' },
      ]);
    }
    const body = await c.req.parseBody({ all: true });
    const puzzleId = typeof body['puzzle_id'] === 'string' ? body['puzzle_id'].trim() : '';
    if (!puzzleId || puzzleId.length > 80) {
      throw new BadRequestError('VALIDATION_ERROR', 'Puzzle tidak valid', [
        { field: 'puzzle_id', message: 'Puzzle wajib diisi' },
      ]);
    }
    const part = body['file'];
    if (!part || typeof part === 'string') {
      throw new BadRequestError('VALIDATION_ERROR', 'Gambar grid wajib diunggah', [
        { field: 'file', message: 'Field multipart `file` wajib berisi gambar' },
      ]);
    }
    const file = part as File;
    const data = await this.shareWinUc.execute({
      userId,
      puzzleId,
      bytes: new Uint8Array(await file.arrayBuffer()),
      mimeType: file.type || null,
      filename: file.name || null,
    });
    return c.json({
      success: true as const,
      data: { mode: data.mode, tries: data.tries, image_url: data.imageUrl },
    });
  }
}