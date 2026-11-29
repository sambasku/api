import { ForbiddenError } from '@/shared/errors/app-error';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { MIN_VERIFIER_LEVEL } from '../domain/entities/verifier-application.entity';
import type { VerifierApplicationRepository } from '../domain/repositories/verifier-application.repository';

export async function assertEnoughContributions(
  _appRepo: VerifierApplicationRepository,
  userRepo: UserRepository,
  userId: string,
): Promise<void> {
  const user = await userRepo.findById(userId);
  if (user && user.levelSeen >= MIN_VERIFIER_LEVEL) return;
  throw new ForbiddenError(
    'VERIFIER_LEVEL_TOO_LOW',
    `Kamu perlu minimal Level ${MIN_VERIFIER_LEVEL} sebelum mengajukan verifikator.`,
  );
}
