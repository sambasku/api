import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { ForbiddenError } from '@/shared/errors/app-error';
import type { UserBlock } from '../../domain/entities/user-block.entity';
import type { UserBlockRepository } from '../../domain/repositories/user-block.repository';

export class ListMyBlocksUseCase {
  constructor(private readonly blocks: UserBlockRepository) {}

  async execute(
    blockerId: string,
    limit = 20,
    cursor?: string,
  ): Promise<{ items: UserBlock[]; nextCursor: string | null; hasMore: boolean }> {
    if (!blockerId || blockerId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk melihat daftar blokir',
      );
    }
    return this.blocks.listByBlocker(blockerId, Math.min(Math.max(limit, 1), 50), cursor);
  }
}
