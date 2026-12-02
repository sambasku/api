import { ValidationError } from '@/shared/errors/app-error';
import {
  AUTO_VERIFY_BY_VOTE_ENABLED_KEY,
  DEFAULT_VOTING_WARGA_NET_THRESHOLD,
  DEFAULT_VOTING_WARGA_UNIQUE_VOTERS_THRESHOLD,
  VOTING_WARGA_NET_THRESHOLD_KEY,
  VOTING_WARGA_UNIQUE_VOTERS_THRESHOLD_KEY,
} from '@/modules/legal/domain/entities/app-setting.entity';
import type { AppSettingsRepository } from '@/modules/legal/domain/repositories/app-settings.repository';
import {
  VOTING_WARGA_NET_THRESHOLD,
  VOTING_WARGA_UNIQUE_VOTERS_THRESHOLD,
} from '@/shared/constants/voting-warga';
import type { PeriksaKataStats } from '../../domain/entities/periksa-kata-stats.entity';
import type { VoteRepository } from '../../domain/repositories/vote.repository';

const ALLOWED_DAYS = new Set([7, 28, 30, 90]);

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (raw == null || raw.trim() === '') return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export class GetPeriksaKataStatsUseCase {
  constructor(
    private readonly voteRepo: VoteRepository,
    private readonly settingsRepo: AppSettingsRepository,
  ) {}

  async execute(days: number, now = new Date()): Promise<PeriksaKataStats> {
    if (!ALLOWED_DAYS.has(days)) {
      throw new ValidationError([{ field: 'days', message: 'days harus 7, 28, 30, atau 90' }]);
    }
    const [core, thresholds] = await Promise.all([
      this.voteRepo.getPeriksaKataStats(days, now),
      this.loadThresholds(),
    ]);
    return { days, ...core, thresholds };
  }

  private async loadThresholds(): Promise<PeriksaKataStats['thresholds']> {
    const [enabledRaw, netRaw, uniqueRaw] = await Promise.all([
      this.settingsRepo.getValue(AUTO_VERIFY_BY_VOTE_ENABLED_KEY),
      this.settingsRepo.getValue(VOTING_WARGA_NET_THRESHOLD_KEY),
      this.settingsRepo.getValue(VOTING_WARGA_UNIQUE_VOTERS_THRESHOLD_KEY),
    ]);
    return {
      autoVerifyByVoteEnabled: enabledRaw === 'true',
      netThreshold: parsePositiveInt(
        netRaw,
        DEFAULT_VOTING_WARGA_NET_THRESHOLD || VOTING_WARGA_NET_THRESHOLD,
      ),
      uniqueVotersThreshold: parsePositiveInt(
        uniqueRaw,
        DEFAULT_VOTING_WARGA_UNIQUE_VOTERS_THRESHOLD || VOTING_WARGA_UNIQUE_VOTERS_THRESHOLD,
      ),
    };
  }
}