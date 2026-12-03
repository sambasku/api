import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { isSystemUserId } from '@/shared/constants/system-users';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';
import type { UserBlock } from '../../domain/entities/user-block.entity';
import type { UserBlockRepository } from '../../domain/repositories/user-block.repository';

export type BlockUserResult = {
  block: UserBlock;
  created: boolean;
};

export class BlockUserUseCase {
  constructor(
    private readonly blocks: UserBlockRepository,
    private readonly users: UserRepository,
  ) {}

  async execute(blockerId: string, blockedId: string): Promise<BlockUserResult> {
    if (!blockerId || blockerId === ANONIM_USER_ID) {
      throw new ForbiddenError('LOGIN_REQUIRED', 'Masuk dulu ya untuk memblokir');
    }
    if (!blockedId || blockedId === blockerId) {
      throw new BadRequestError(
        'CANNOT_BLOCK_SELF',
        'Kamu tidak bisa memblokir akun sendiri',
      );
    }
    if (isSystemUserId(blockedId)) {
      throw new BadRequestError(
        'CANNOT_BLOCK_SYSTEM',
        'Akun sistem tidak bisa diblokir',
      );
    }

    const target = await this.users.findById(blockedId);
    if (!target || target.deletedAt) {
      throw new NotFoundError('USER_NOT_FOUND', 'Pengguna tidak ditemukan');
    }

    const existed = await this.blocks.isBlocked(blockerId, blockedId);
    const block = await this.blocks.create(blockerId, blockedId);
    return { block, created: !existed };
  }
}
