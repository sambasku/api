import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { isSystemUserId } from '@/shared/constants/system-users';
import { BadRequestError, ForbiddenError } from '@/shared/errors/app-error';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import type { UserFollow } from '../../domain/entities/user-follow.entity';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import { resolveFollowUser } from '../resolve-follow-user';

export type FollowUserResult = {
  follow: UserFollow;
  created: boolean;
  username: string;
};

export class FollowUserUseCase {
  constructor(
    private readonly follows: UserFollowRepository,
    private readonly users: UserRepository,
    private readonly blocks: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
  ) {}

  async execute(actorId: string, username: string): Promise<FollowUserResult> {
    if (!actorId || actorId === ANONIM_USER_ID) {
      throw new ForbiddenError('LOGIN_REQUIRED', 'Masuk dulu ya untuk mengikuti');
    }

    const target = await resolveFollowUser(this.users, username);
    if (target.id === actorId) {
      throw new BadRequestError(
        'CANNOT_FOLLOW_SELF',
        'Kamu tidak bisa mengikuti akun sendiri',
      );
    }
    if (isSystemUserId(target.id)) {
      throw new BadRequestError(
        'CANNOT_FOLLOW_SYSTEM',
        'Akun sistem tidak bisa diikuti',
      );
    }
    if (await this.blocks.isBlockedEitherWay(actorId, target.id)) {
      throw new ForbiddenError(
        'USER_BLOCKED',
        'Kamu tidak bisa mengikuti pengguna ini',
      );
    }

    const result = await this.follows.create(actorId, target.id);
    return { ...result, username: target.username };
  }
}
