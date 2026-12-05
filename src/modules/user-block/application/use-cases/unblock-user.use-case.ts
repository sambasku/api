import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import type { UserBlockRepository } from '../../domain/repositories/user-block.repository';

export class UnblockUserUseCase {
  constructor(private readonly blocks: UserBlockRepository) {}

  async execute(blockerId: string, blockedId: string): Promise<void> {
    if (!blockerId || blockerId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk membuka blokir',
      );
    }
    const ok = await this.blocks.delete(blockerId, blockedId);
    if (!ok) {
      throw new NotFoundError('BLOCK_NOT_FOUND', 'Blokir tidak ditemukan');
    }
  }
}
