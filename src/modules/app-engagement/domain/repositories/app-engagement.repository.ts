import type {
  AppSessionInput,
  EngagementStats,
  TopUserRow,
  TopUserSort,
} from '../entities/app-engagement.entity';

export interface AppEngagementRepository {
  insertSession(id: string, input: AppSessionInput): Promise<void>;
  getStats(days: number, now?: Date): Promise<EngagementStats>;
  getTopUsers(params: {
    start: Date;
    end: Date;
    limit: number;
    sort: TopUserSort;
  }): Promise<TopUserRow[]>;
}