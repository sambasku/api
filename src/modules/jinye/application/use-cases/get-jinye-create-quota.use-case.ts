import type { JinyeRepository } from '../../domain/repositories/jinye.repository';
import {
  JINYE_CREATE_QUOTA_MS,
  isJinyeCreateQuotaEnforced,
} from '../utils/jinye-quota';

export type JinyeCreateQuotaStatus = {
  availableAt: string | null;
  cooldownSeconds: number;
  lastCreatedAt: string | null;
};

const COOLDOWN_SECONDS = JINYE_CREATE_QUOTA_MS / 1000;

function cooldownRemainingMs(lastAt: Date, now = new Date()): number {
  const elapsed = now.getTime() - lastAt.getTime();
  return Math.max(0, JINYE_CREATE_QUOTA_MS - elapsed);
}

export class GetJinyeCreateQuotaUseCase {
  constructor(private readonly repo: JinyeRepository) {}

  async execute(userId: string): Promise<JinyeCreateQuotaStatus> {
    if (!isJinyeCreateQuotaEnforced()) {
      return {
        availableAt: null,
        cooldownSeconds: COOLDOWN_SECONDS,
        lastCreatedAt: null,
      };
    }

    const last = await this.repo.findLatestQuotaConsumingCreatedAtByUser(userId);
    if (!last) {
      return {
        availableAt: null,
        cooldownSeconds: COOLDOWN_SECONDS,
        lastCreatedAt: null,
      };
    }

    const lastIso = last.toISOString();
    const remainMs = cooldownRemainingMs(last);
    if (remainMs <= 0) {
      return {
        availableAt: null,
        cooldownSeconds: COOLDOWN_SECONDS,
        lastCreatedAt: lastIso,
      };
    }

    const availableAt = new Date(last.getTime() + JINYE_CREATE_QUOTA_MS).toISOString();
    return {
      availableAt,
      cooldownSeconds: COOLDOWN_SECONDS,
      lastCreatedAt: lastIso,
    };
  }
}