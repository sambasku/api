import { ValidationError } from '@/shared/errors/app-error';
import type { EngagementStats } from '../../domain/entities/app-engagement.entity';
import type { AppEngagementRepository } from '../../domain/repositories/app-engagement.repository';

const ALLOWED_DAYS = new Set([7, 28, 30, 90]);

export class GetAppEngagementStatsUseCase {
  constructor(private readonly repo: AppEngagementRepository) {}

  async execute(days: number, now = new Date()): Promise<EngagementStats> {
    if (!ALLOWED_DAYS.has(days)) {
      throw new ValidationError([{ field: 'days', message: 'days harus 7, 28, 30, atau 90' }]);
    }
    return this.repo.getStats(days, now);
  }
}