import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import { viewerKey } from '@/shared/http/viewer-key';
import type { z } from 'zod';
import type { MerangkaiUseCases } from '../../application/merangkai.use-cases';
import type {
  merangkaiDailyLeaderboardQuerySchema,
  merangkaiStartBodySchema,
  merangkaiSubmitBodySchema,
} from './validators/merangkai.validator';
import type { HexCell } from '../../domain/hex-grid';

type StartBody = z.infer<typeof merangkaiStartBodySchema>;
type SubmitBody = z.infer<typeof merangkaiSubmitBodySchema>;
type DailyLeaderboardQuery = z.infer<typeof merangkaiDailyLeaderboardQuerySchema>;

export class MerangkaiController {
  constructor(private readonly uc: MerangkaiUseCases) {}

  async getDailyLeaderboard(
    c: Context<{ Variables: AppVariables }>,
    query: DailyLeaderboardQuery,
  ) {
    const data = await this.uc.getDailyLeaderboard({
      dailyDate: query.date,
      limit: query.limit,
    });
    return c.json({ success: true as const, data });
  }

  async start(c: Context<{ Variables: AppVariables }>, body: StartBody) {
    const data = await this.uc.startSession({
      mode: body.mode,
      viewerKey: viewerKey(c),
    });
    return c.json({ success: true as const, data });
  }

  async getSession(c: Context<{ Variables: AppVariables }>, sessionId: string) {
    const data = await this.uc.getSession({
      sessionId,
      viewerKey: viewerKey(c),
    });
    return c.json({ success: true as const, data });
  }

  async submit(
    c: Context<{ Variables: AppVariables }>,
    sessionId: string,
    body: SubmitBody,
  ) {
    const cells: HexCell[] = body.cells.map(([r, cc]) => ({ r, c: cc }));
    const data = await this.uc.submitWord({
      sessionId,
      viewerKey: viewerKey(c),
      submitId: body.submit_id,
      cells,
    });
    return c.json({ success: true as const, data });
  }
}