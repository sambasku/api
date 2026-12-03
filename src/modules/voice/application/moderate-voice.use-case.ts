import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import { env } from '@/shared/config/env';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '@/shared/errors/app-error';
import {
  muteVoiceParticipantMic,
  removeVoiceParticipant,
} from '../infrastructure/livekit-room-service';
import type { VoiceKickDenialRepository } from '../infrastructure/voice-kick-denial.repository';

export type ModerateVoiceAction = 'kick' | 'mute';

export interface ModerateVoiceResult {
  action: ModerateVoiceAction;
  identity: string;
  room: string;
  deniedUntil?: string;
  mutedCount?: number;
}

export type RemoveVoiceFn = typeof removeVoiceParticipant;
export type MuteVoiceFn = typeof muteVoiceParticipantMic;

/**
 * Kick / mute peserta voice. Hanya verifikator (reviewer/editor/admin/root).
 * Tolak self dan sesama moderator.
 */
export class ModerateVoiceUseCase {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly kickDenials: VoiceKickDenialRepository,
    private readonly removeParticipant: RemoveVoiceFn = removeVoiceParticipant,
    private readonly muteMic: MuteVoiceFn = muteVoiceParticipantMic,
  ) {}

  async execute(cmd: {
    actorId: string;
    actorRoles: string[];
    identity: string;
    action: ModerateVoiceAction;
  }): Promise<ModerateVoiceResult> {
    if (!isVerifierRole(cmd.actorRoles)) {
      throw new ForbiddenError(
        'VOICE_MOD_FORBIDDEN',
        'Hanya verifikator yang bisa memoderasi voice.',
      );
    }

    const identity = cmd.identity.trim();
    if (!identity) {
      throw new BadRequestError('IDENTITY_REQUIRED', 'Identity peserta wajib.');
    }
    if (identity === cmd.actorId) {
      throw new BadRequestError(
        'CANNOT_MODERATE_SELF',
        'Kamu tidak bisa memoderasi diri sendiri.',
      );
    }

    const target = await this.userRepo.findById(identity);
    if (!target || target.deletedAt) {
      throw new NotFoundError('USER_NOT_FOUND', 'Pengguna tidak ditemukan');
    }
    if (isVerifierRole(target.roles)) {
      throw new ForbiddenError(
        'CANNOT_MODERATE_MODERATOR',
        'Sesama moderator tidak bisa di-kick atau di-mute.',
      );
    }

    const url = env.LIVEKIT_URL?.trim();
    const apiKey = env.LIVEKIT_API_KEY?.trim();
    const apiSecret = env.LIVEKIT_API_SECRET?.trim();
    const room = (env.LIVEKIT_ROOM_NAME?.trim() || 'sambasku-global').trim();
    if (!url || !apiKey || !apiSecret) {
      throw new ServiceUnavailableError(
        'VOICE_UNAVAILABLE',
        'Voice room belum dikonfigurasi.',
      );
    }

    const livekit = { wsUrl: url, apiKey, apiSecret, room, identity };

    if (cmd.action === 'kick') {
      await this.removeParticipant(livekit);
      const { deniedUntil } = await this.kickDenials.upsertDenial(
        identity,
        cmd.actorId,
      );
      return {
        action: 'kick',
        identity,
        room,
        deniedUntil: deniedUntil.toISOString(),
      };
    }

    const { mutedCount } = await this.muteMic(livekit);
    if (mutedCount === 0) {
      throw new ConflictError(
        'VOICE_NO_AUDIO_TRACK',
        'Peserta belum menyalakan mic, atau sudah keluar room.',
      );
    }
    return {
      action: 'mute',
      identity,
      room,
      mutedCount,
    };
  }
}
