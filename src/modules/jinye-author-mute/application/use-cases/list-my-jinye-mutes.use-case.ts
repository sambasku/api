import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { ForbiddenError } from '@/shared/errors/app-error';
import type { JinyeAuthorMute } from '../../domain/entities/jinye-author-mute.entity';
import type { JinyeAuthorMuteRepository } from '../../domain/repositories/jinye-author-mute.repository';

export class ListMyJinyeMutesUseCase {
  constructor(private readonly mutes: JinyeAuthorMuteRepository) {}

  async execute(
    muterId: string,
    limit = 20,
    cursor?: string,
  ): Promise<{
    items: JinyeAuthorMute[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    if (!muterId || muterId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk melihat daftar bisu Jinye',
      );
    }
    return this.mutes.listByMuter(
      muterId,
      Math.min(Math.max(limit, 1), 50),
      cursor,
    );
  }
}
