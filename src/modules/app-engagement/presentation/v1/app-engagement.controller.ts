import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import { ValidationError } from '@/shared/errors/app-error';
import { normalizedDeviceId } from '@/shared/middlewares/rate-limit.middleware';
import type { RecordAppSessionUseCase } from '../../application/use-cases/record-app-session.use-case';
import type { GetAppEngagementStatsUseCase } from '../../application/use-cases/get-app-engagement-stats.use-case';
import type { GetAppEngagementTopUsersUseCase } from '../../application/use-cases/get-app-engagement-top-users.use-case';
import type { RecordAppSessionBody } from './validators/app-engagement.validator';
import type { TopUserSort } from '../../domain/entities/app-engagement.entity';

export class AppEngagementController {
  constructor(
    private readonly deps: {
      record: RecordAppSessionUseCase;
      stats: GetAppEngagementStatsUseCase;
      topUsers: GetAppEngagementTopUsersUseCase;
    },
  ) {}

  async recordSession(c: Context<{ Variables: AppVariables }>, body: RecordAppSessionBody) {
    const deviceId = normalizedDeviceId(c);
    if (!deviceId) {
      throw new ValidationError([{ field: 'X-Device-Id', message: 'Header X-Device-Id wajib (8–64 karakter)' }]);
    }
    const userId = c.get('user')?.user_id ?? null;
    const result = await this.deps.record.execute({
      deviceId,
      userId,
      startedAt: new Date(body.started_at),
      endedAt: new Date(body.ended_at),
      durationSec: body.duration_sec,
      platform: body.platform,
      appVersion: body.app_version ?? null,
      appFlavor: body.app_flavor ?? null,
    });
    return c.json({ success: true as const, data: result });
  }

  async stats(c: Context, days: number) {
    const data = await this.deps.stats.execute(days);
    return c.json({ success: true as const, data });
  }

  async topUsers(c: Context, days: number, sort: TopUserSort, limit: number) {
    const data = await this.deps.topUsers.execute({ days, sort, limit });
    return c.json({ success: true as const, data });
  }
}