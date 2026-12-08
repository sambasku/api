import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { isSystemUserId } from '@/shared/constants/system-users';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';
import type { JinyeAuthorMute } from '../../domain/entities/jinye-author-mute.entity';
import type { JinyeAuthorMuteRepository } from '../../domain/repositories/jinye-author-mute.repository';

export type MuteJinyeAuthorResult = {
  mute: JinyeAuthorMute;
  created: boolean;
};

export class MuteJinyeAuthorUseCase {
  constructor(
    private readonly mutes: JinyeAuthorMuteRepository,
    private readonly users: UserRepository,
  ) {}

  async execute(
    muterId: string,
    mutedId: string,
  ): Promise<MuteJinyeAuthorResult> {
    if (!muterId || muterId === ANONIM_USER_ID) {
      throw new ForbiddenError(
        'LOGIN_REQUIRED',
        'Masuk dulu ya untuk membisukan Jinye',
      );
    }
    if (!mutedId || mutedId === muterId) {
      throw new BadRequestError(
        'CANNOT_MUTE_SELF',
        'Kamu tidak bisa membisukan akun sendiri',
      );
    }
    if (isSystemUserId(mutedId)) {
      throw new BadRequestError(
        'CANNOT_MUTE_SYSTEM',
        'Akun sistem tidak bisa dibisukan',
      );
    }

    const target = await this.users.findById(mutedId);
    if (!target || target.deletedAt) {
      throw new NotFoundError('USER_NOT_FOUND', 'Pengguna tidak ditemukan');
    }

    const existed = await this.mutes.isMuted(muterId, mutedId);
    const mute = await this.mutes.create(muterId, mutedId);
    return { mute, created: !existed };
  }
}
