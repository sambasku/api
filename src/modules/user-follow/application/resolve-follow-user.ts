import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { User } from '@/modules/auth/domain/entities/user.entity';
import { NotFoundError } from '@/shared/errors/app-error';

export async function resolveFollowUser(
  users: UserRepository,
  username: string,
): Promise<User> {
  const target = await users.findByUsername(username.trim());
  if (!target || target.deletedAt || !target.isActive) {
    throw new NotFoundError('USER_NOT_FOUND', 'Pengguna tidak ditemukan');
  }
  return target;
}
