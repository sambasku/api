import type { ActivityEventRepository } from '@/modules/activity/domain/repositories/activity-event.repository';
import type { ActivityRepository } from '@/modules/activity/domain/repositories/activity.repository';
import type { UploadPublicImageUseCase } from '@/modules/public-image/application/use-cases/upload-public-image.use-case';
import { NotFoundError } from '@/shared/errors/app-error';
import { assertWordCardSharePng } from '../../domain/word-card-share-image';
import {
  buildWordCardSharePayload,
  normalizeWordCardShareCaption,
} from '../../domain/word-card-share-payload';

export type ShareWordCardToFeedResult = {
  imageUrl: string;
  recorded: boolean;
};

export class ShareWordCardToFeedUseCase {
  constructor(
    private readonly activityRepo: Pick<ActivityRepository, 'recordCardShare'>,
    private readonly events: Pick<ActivityEventRepository, 'append'>,
    private readonly images: Pick<UploadPublicImageUseCase, 'execute'>,
  ) {}

  async execute(input: {
    userId: string;
    wordId: string;
    bytes: Uint8Array;
    mimeType: string | null;
    filename: string | null;
    caption?: string | null;
  }): Promise<ShareWordCardToFeedResult> {
    assertWordCardSharePng(input.bytes);
    const caption = normalizeWordCardShareCaption(input.caption);

    const shareLog = await this.activityRepo.recordCardShare(input.userId, input.wordId);
    if (shareLog === 'word_not_found') {
      throw new NotFoundError('WORD_NOT_FOUND', 'Kata tidak ditemukan');
    }
    const recorded = shareLog === 'recorded';

    const uploaded = await this.images.execute({
      bytes: input.bytes,
      mimeType: input.mimeType,
      filename: input.filename,
      purpose: 'word_card',
    });

    const day = new Date().toISOString().slice(0, 10);
    await this.events.append({
      kind: 'card_shared',
      actorId: input.userId,
      targetWordId: input.wordId,
      targetId: input.wordId,
      dedupeKey: `card_share:${input.userId}:${input.wordId}:${day}`,
      payload: buildWordCardSharePayload({
        imageUrl: uploaded.url,
        caption,
      }),
    });

    return { imageUrl: uploaded.url, recorded };
  }
}