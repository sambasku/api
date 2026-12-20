import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';

export const MERANGKAI_MODES = ['free', 'challenge', 'challenge_daily'] as const;
export type MerangkaiMode = (typeof MERANGKAI_MODES)[number];

export const MERANGKAI_REFILL_STYLES = ['replace', 'longsor'] as const;
export type MerangkaiRefillStyle = (typeof MERANGKAI_REFILL_STYLES)[number];

export const MERANGKAI_SESSION_STATUSES = [
  'in_progress',
  'won',
  'lost',
  'expired',
] as const;
export type MerangkaiSessionStatus = (typeof MERANGKAI_SESSION_STATUSES)[number];

export type MerangkaiFoundRow = {
  normalized: string;
  word_id: string;
  lemma: string;
};

export type MerangkaiPrivateState = {
  reserve_queue: string[];
  pool_normalized: string[];
};

export type MerangkaiSubmitResponseWire = Record<string, unknown>;

export const merangkaiSessions = sqliteTable(
  'merangkai_sessions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    viewerKey: text('viewer_key').notNull(),
    mode: text('mode', { enum: MERANGKAI_MODES }).notNull(),
    status: text('status', { enum: MERANGKAI_SESSION_STATUSES })
      .notNull()
      .default('in_progress'),
    boardJson: text('board_json', { mode: 'json' })
      .$type<string[]>()
      .notNull(),
    foundJson: text('found_json', { mode: 'json' })
      .$type<MerangkaiFoundRow[]>()
      .notNull()
      .$defaultFn(() => []),
    privateStateJson: text('private_state_json', { mode: 'json' })
      .$type<MerangkaiPrivateState>()
      .notNull(),
    targetCount: integer('target_count'),
    endsAt: integer('ends_at', { mode: 'timestamp' }),
    comboStreak: integer('combo_streak').notNull().default(0),
    lastWordAt: integer('last_word_at', { mode: 'timestamp' }),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    dailyDate: text('daily_date'),
    refillStyle: text('refill_style', { enum: MERANGKAI_REFILL_STYLES })
      .notNull()
      .default('replace'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('merangkai_sessions_viewer_idx').on(t.viewerKey),
    index('merangkai_sessions_status_idx').on(t.status),
    index('merangkai_sessions_daily_viewer_idx').on(t.dailyDate, t.viewerKey),
  ],
);

export const merangkaiDailyBoards = sqliteTable('merangkai_daily_boards', {
  dailyDate: text('daily_date').primaryKey(),
  boardJson: text('board_json', { mode: 'json' })
    .$type<string[]>()
    .notNull(),
  privateStateJson: text('private_state_json', { mode: 'json' })
    .$type<MerangkaiPrivateState>()
    .notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const merangkaiDailyLeaderboard = sqliteTable(
  'merangkai_daily_leaderboard',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    dailyDate: text('daily_date').notNull(),
    viewerKey: text('viewer_key').notNull(),
    userId: text('user_id'),
    foundCount: integer('found_count').notNull(),
    secondsRemaining: integer('seconds_remaining').notNull(),
    status: text('status', { enum: MERANGKAI_SESSION_STATUSES }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('merangkai_daily_lb_date_viewer_uidx').on(t.dailyDate, t.viewerKey),
    index('merangkai_daily_lb_date_rank_idx').on(
      t.dailyDate,
      t.foundCount,
      t.secondsRemaining,
    ),
  ],
);

export const merangkaiSubmits = sqliteTable(
  'merangkai_submits',
  {
    submitId: text('submit_id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => merangkaiSessions.id),
    responseJson: text('response_json', { mode: 'json' })
      .$type<MerangkaiSubmitResponseWire>()
      .notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('merangkai_submits_session_idx').on(t.sessionId)],
);

export const merangkaiDictMisses = sqliteTable(
  'merangkai_dict_misses',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    normalizedLemma: text('normalized_lemma').notNull(),
    hitCount: integer('hit_count').notNull().default(1),
    hasPendingContribution: integer('has_pending_contribution', { mode: 'boolean' })
      .notNull()
      .default(false),
    pendingContributionId: text('pending_contribution_id'),
    sampleSessionId: text('sample_session_id'),
    firstSeenAt: integer('first_seen_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    lastSeenAt: integer('last_seen_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('merangkai_dict_misses_lemma_uidx').on(t.normalizedLemma),
    index('merangkai_dict_misses_pending_idx').on(t.hasPendingContribution),
  ],
);