import { z } from 'zod';

const isoDate = z.string().datetime({ offset: true, message: 'Harus ISO-8601 dengan timezone' });

export const recordAppSessionBodySchema = z.object({
  started_at: isoDate,
  ended_at: isoDate,
  duration_sec: z.number().int().positive(),
  platform: z.enum(['android', 'ios']),
  app_version: z.string().max(32).nullable().optional(),
  app_flavor: z.string().max(32).nullable().optional(),
});
export type RecordAppSessionBody = z.infer<typeof recordAppSessionBodySchema>;

export const recordAppSessionResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ id: z.string() }),
});

export const appEngagementDaysQuerySchema = z.object({
  days: z.coerce.number().int().default(28),
});

export const topUsersQuerySchema = z.object({
  days: z.coerce.number().int().default(28),
  sort: z.enum(['sessions', 'active_days', 'total_duration_sec']).default('sessions'),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

const dailyPointSchema = z.object({
  date_wib: z.string(),
  dau: z.number(),
  sessions: z.number(),
  total_duration_sec: z.number(),
  avg_session_duration_sec: z.number(),
});

const peakSchema = z.object({
  hour_wib: z.number(),
  sessions: z.number(),
});

export const engagementStatsResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    days: z.number(),
    daily: z.array(dailyPointSchema),
    summary: z.object({
      avg_dau: z.number(),
      total_sessions: z.number(),
      avg_session_duration_sec: z.number(),
      login_session_share: z.number(),
    }),
    retention: z.object({
      d1: z.number(),
      d7: z.number(),
      d30: z.number(),
    }),
    peaks: z.array(peakSchema),
  }),
});

const topUserSchema = z.object({
  user_id: z.string(),
  username: z.string(),
  display_name: z.string().nullable(),
  session_count: z.number(),
  active_days: z.number(),
  total_duration_sec: z.number(),
  avg_session_duration_sec: z.number(),
});

export const topUsersResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    days: z.number(),
    sort: z.enum(['sessions', 'active_days', 'total_duration_sec']),
    users: z.array(topUserSchema),
  }),
});