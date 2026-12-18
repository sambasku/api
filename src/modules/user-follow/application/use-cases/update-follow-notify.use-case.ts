import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import { resolveFollowUser } from '../resolve-follow-user';

export class UpdateFollowNotifyUseCase {
  constructor(
    private readonly follows: UserFollowRepository,
    private readonly users: UserRepository,
  ) {}

  async execute(
    actorId: string,
    username: string,
    notifyBekesah: boolean,
  ): Promise<{ username: string; notifyBekesah: boolean }> {
    if (!actorId || actorId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk mengubah notifikasi',
      );
    }
    const target = await resolveFollowUser(this.users, username);
    const row = await this.follows.updateNotify(actorId, target.id, notifyBekesah);
    if (!row) {
      throw new NotFoundError(
        'NOT_FOLLOWING',
        'Kamu belum mengikuti pengguna ini',
      );
    }
    return { username: target.username, notifyBekesah: row.notifyBekesah };
  }
}
