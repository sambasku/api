import { ValidationError } from '@/shared/errors/app-error';
import type { TopUserRow, TopUserSort } from '../../domain/entities/app-engagement.entity';
import type { AppEngagementRepository } from '../../domain/repositories/app-engagement.repository';
import { wibDateString, windowStartFromDays } from '../../domain/wib';

const ALLOWED_DAYS = new Set([7, 28, 90]);

export interface GetTopUsersInput {
  days: number;
  sort: TopUserSort;
  limit: number;
  now?: Date;
}

export class GetAppEngagementTopUsersUseCase {
  constructor(private readonly repo: AppEngagementRepository) {}

  async execute(input: GetTopUsersInput): Promise<{ days: number; sort: TopUserSort; users: TopUserRow[] }> {
    if (!ALLOWED_DAYS.has(input.days)) {
      throw new ValidationError([{ field: 'days', message: 'days harus 7, 28, atau 90' }]);
    }
    const limit = Math.min(Math.max(input.limit, 1), 50);
    const now = input.now ?? new Date();
    const endYmd = wibDateString(now);
    const start = windowStartFromDays(endYmd, input.days);
    const users = await this.repo.getTopUsers({
      start,
      end: now,
      limit,
      sort: input.sort,
    });
    return { days: input.days, sort: input.sort, users };
  }
}