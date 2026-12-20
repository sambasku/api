import type { ActivityEventRepository } from '@/modules/activity/domain/repositories/activity-event.repository';
import type { UploadPublicImageUseCase } from '@/modules/public-image/application/use-cases/upload-public-image.use-case';
import { ConflictError, NotFoundError } from '@/shared/errors/app-error';
import { assertTujumanSharePng } from '../domain/tujuman-share-image';
import {
  buildTujumanSharePayload,
  normalizeTujumanShareCaption,
} from '../domain/tujuman-share-payload';
import type { TujumanRepository } from '../domain/repositories/tujuman.repository';

export type ShareTujumanWinResult = {
  mode: 'daily' | 'practice';
  tries: number;
  imageUrl: string;
};

/**
 * Satu event publik per user per puzzle. Share ulang menimpa payload
 * (gambar + copy), waktu kejadian tetap.
 */
export class ShareTujumanWinUseCase {
  constructor(
    private readonly plays: Pick<TujumanRepository, 'findPlay'>,
    private readonly events: Pick<ActivityEventRepository, 'append'>,
    private readonly images: Pick<UploadPublicImageUseCase, 'execute'>,
  ) {}

  async execute(input: {
    userId: string;
    puzzleId: string;
    bytes: Uint8Array;
    mimeType: string | null;
    filename: string | null;
    caption?: string | null;
  }): Promise<ShareTujumanWinResult> {
    // Murah dulu (tanpa query) sebelum menyentuh DB / storage.
    assertTujumanSharePng(input.bytes);
    const caption = normalizeTujumanShareCaption(input.caption);
    const viewerKey = `u:${input.userId}`;
    const play = await this.plays.findPlay(input.puzzleId, viewerKey);
    if (!play) {
      throw new NotFoundError(
        'TUJUMAN_PLAY_NOT_FOUND',
        'Mainan ini tidak ketemu di akun kamu. Main sambil masuk, lalu bagikan.',
      );
    }
    if (play.status !== 'won') {
      throw new ConflictError(
        'TUJUMAN_NOT_WON',
        'Bagikan ke linimasa setelah tebakan benar.',
      );
    }

    const uploaded = await this.images.execute({
      bytes: input.bytes,
      mimeType: input.mimeType,
      filename: input.filename,
      purpose: 'tujuman',
    });
    const tries = play.guesses.length;
    const mode = play.mode === 'practice' ? 'practice' : 'daily';

    await this.events.append({
      kind: 'tujuman_shared',
      actorId: input.userId,
      targetId: mode,
      dedupeKey: `tujuman_share:${input.userId}:${input.puzzleId}`,
      payload: buildTujumanSharePayload({
        mode,
        tries,
        imageUrl: uploaded.url,
        caption,
      }),
    });

    return { mode, tries, imageUrl: uploaded.url };
  }
}
