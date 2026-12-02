export interface AppSessionInput {
  userId: string | null;
  deviceId: string;
  startedAt: Date;
  endedAt: Date;
  durationSec: number;
  platform: 'android' | 'ios';
  appVersion: string | null;
  appFlavor: string | null;
}

export interface DailyEngagementPoint {
  date_wib: string;
  dau: number;
  sessions: number;
  total_duration_sec: number;
  avg_session_duration_sec: number;
}

export interface EngagementStats {
  days: number;
  daily: DailyEngagementPoint[];
  summary: {
    avg_dau: number;
    total_sessions: number;
    avg_session_duration_sec: number;
    login_session_share: number;
  };
  retention: { d1: number; d7: number; d30: number };
  peaks: PeakHourRow[];
}

export interface PeakHourRow {
  hour_wib: number;
  sessions: number;
}

export interface TopUserRow {
  user_id: string;
  username: string;
  display_name: string | null;
  session_count: number;
  active_days: number;
  total_duration_sec: number;
  avg_session_duration_sec: number;
}

export type TopUserSort = 'sessions' | 'active_days' | 'total_duration_sec';