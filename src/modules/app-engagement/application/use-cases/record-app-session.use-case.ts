import { ValidationError } from '@/shared/errors/app-error';
import { generateId } from '@/shared/utils/ulid';
import type { AppEngagementRepository } from '../../domain/repositories/app-engagement.repository';
import type { AppSessionInput } from '../../domain/entities/app-engagement.entity';

const MIN_DURATION_SEC = 1;
const MAX_DURATION_SEC = 8 * 60 * 60;

export interface RecordAppSessionCommand {
  deviceId: string;
  userId: string | null;
  startedAt: Date;
  endedAt: Date;
  durationSec: number;
  platform: 'android' | 'ios';
  appVersion: string | null;
  appFlavor: string | null;
}

export class RecordAppSessionUseCase {
  constructor(private readonly repo: AppEngagementRepository) {}

  async execute(input: RecordAppSessionCommand): Promise<{ id: string }> {
    if (!input.deviceId) {
      throw new ValidationError([{ field: 'X-Device-Id', message: 'Header X-Device-Id wajib (8–64 karakter)' }]);
    }
    if (input.endedAt < input.startedAt) {
      throw new ValidationError([{ field: 'ended_at', message: 'ended_at harus setelah started_at' }]);
    }
    if (input.durationSec < MIN_DURATION_SEC || input.durationSec > MAX_DURATION_SEC) {
      throw new ValidationError([
        { field: 'duration_sec', message: `Durasi sesi harus ${MIN_DURATION_SEC}–${MAX_DURATION_SEC} detik` },
      ]);
    }
    const derived = Math.round((input.endedAt.getTime() - input.startedAt.getTime()) / 1000);
    if (Math.abs(derived - input.durationSec) > 120) {
      throw new ValidationError([
        { field: 'duration_sec', message: 'duration_sec tidak selaras dengan started_at/ended_at' },
      ]);
    }

    const payload: AppSessionInput = {
      userId: input.userId,
      deviceId: input.deviceId,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      durationSec: input.durationSec,
      platform: input.platform,
      appVersion: input.appVersion,
      appFlavor: input.appFlavor,
    };
    const id = generateId();
    await this.repo.insertSession(id, payload);
    return { id };
  }
}