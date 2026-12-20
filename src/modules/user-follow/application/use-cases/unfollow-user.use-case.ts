import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { ForbiddenError } from '@/shared/errors/app-error';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import { resolveFollowUser } from '../resolve-follow-user';

export class UnfollowUserUseCase {
  constructor(
    private readonly follows: UserFollowRepository,
    private readonly users: UserRepository,
  ) {}

  async execute(actorId: string, username: string): Promise<{ username: string }> {
    if (!actorId || actorId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk berhenti mengikuti',
      );
    }
    const target = await resolveFollowUser(this.users, username);
    await this.follows.delete(actorId, target.id);
    return { username: target.username };
  }
}
