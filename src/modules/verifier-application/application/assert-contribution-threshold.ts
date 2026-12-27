import { ForbiddenError } from '@/shared/errors/app-error';
import { MIN_VERIFIER_SUBMITTED_CONTRIBUTIONS } from '../domain/entities/verifier-application.entity';
import type { VerifierApplicationRepository } from '../domain/repositories/verifier-application.repository';

export async function assertEnoughContributions(
  appRepo: VerifierApplicationRepository,
  userId: string,
): Promise<void> {
  const total = await appRepo.countSubmittedContributions(userId);
  if (total >= MIN_VERIFIER_SUBMITTED_CONTRIBUTIONS) return;
  throw new ForbiddenError(
    'VERIFIER_SUBMISSIONS_TOO_LOW',
    `Kamu perlu minimal ${MIN_VERIFIER_SUBMITTED_CONTRIBUTIONS} usulan yang sudah dikirim sebelum mendaftar jadi verifikator.`,
  );
}
