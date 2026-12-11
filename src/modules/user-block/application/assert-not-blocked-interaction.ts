import { ForbiddenError } from '@/shared/errors/app-error';
import type { UserBlockRepository } from '../domain/repositories/user-block.repository';

/** Write-gate: tolak interaksi bila ada blokir salah satu arah. */
export async function assertNotBlockedInteraction(
  blocks: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
  actorId: string,
  peerUserId: string | null | undefined,
): Promise<void> {
  if (!peerUserId || peerUserId === actorId) return;
  if (await blocks.isBlockedEitherWay(actorId, peerUserId)) {
    throw new ForbiddenError(
      'BLOCKED_INTERACTION',
      'Interaksi ini tidak tersedia',
    );
  }
}
