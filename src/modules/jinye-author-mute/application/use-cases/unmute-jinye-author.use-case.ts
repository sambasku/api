import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import type { JinyeAuthorMuteRepository } from '../../domain/repositories/jinye-author-mute.repository';

export class UnmuteJinyeAuthorUseCase {
  constructor(private readonly mutes: JinyeAuthorMuteRepository) {}

  async execute(muterId: string, mutedId: string): Promise<void> {
    if (!muterId || muterId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk membuka bisu Jinye',
      );
    }
    const ok = await this.mutes.delete(muterId, mutedId);
    if (!ok) {
      throw new NotFoundError('MUTE_NOT_FOUND', 'Bisu Jinye tidak ditemukan');
    }
  }
}
