/** Physical SQLite table names stay petakate_* (live data). */
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { generateId } from '@/shared/utils/ulid';
import { words } from './words.schema';

export const TUJUMAN_MODES = ['daily', 'practice'] as const;
export type TujumanMode = (typeof TUJUMAN_MODES)[number];

export const TUJUMAN_PLAY_STATUSES = ['in_progress', 'won', 'lost'] as const;
export type TujumanPlayStatus = (typeof TUJUMAN_PLAY_STATUSES)[number];

export const TUJUMAN_TILE_STATES = ['correct', 'present', 'absent'] as const;
export type TujumanTileState = (typeof TUJUMAN_TILE_STATES)[number];

export type TujumanGuessRow = {
  guess: string;
  guess_id: string;
  tiles: TujumanTileState[] | null;
  status: 'ok' | 'invalid';
  reason?: string;
  /** Tebakan panjang benar tapi belum lemma kamus (tetap makan nyawa). */
  not_in_dict?: boolean;
};

/**
 * Puzzle harian per viewer (akun atau perangkat) untuk satu tanggal WIB.
 * `snapshot_json` dipakai hot path supaya GET today tidak baca app_settings.
 */
export const tujumanDailyAssignments = sqliteTable(
  'petakate_daily_assignments',
  {
    viewerKey: text('viewer_key').notNull(),
    dailyDate: text('daily_date').notNull(),
    puzzleId: text('puzzle_id').notNull(),
    wordId: text('word_id')
      .notNull()
      .references(() => words.id),
    round: integer('round').notNull(),
    snapshotJson: text('snapshot_json').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.viewerKey, t.dailyDate] }),
    index('petakate_daily_assignments_date_idx').on(t.dailyDate),
  ],
);

/** Kata yang pernah jadi puzzle harian (anti-ulang per putaran). */
export const tujumanHistory = sqliteTable('petakate_history', {
  wordId: text('word_id')
    .primaryKey()
    .references(() => words.id),
  usedOn: text('used_on').notNull(),
  round: integer('round').notNull().default(1),
});

/** Progress permainan per puzzle + identitas pembaca. */
export const tujumanPlays = sqliteTable(
  'petakate_plays',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => generateId()),
    puzzleId: text('puzzle_id').notNull(),
    viewerKey: text('viewer_key').notNull(),
    mode: text('mode', { enum: TUJUMAN_MODES }).notNull(),
    dailyDate: text('daily_date'),
    remaining: integer('remaining').notNull().default(6),
    status: text('status', { enum: TUJUMAN_PLAY_STATUSES })
      .notNull()
      .default('in_progress'),
    guessesJson: text('guesses_json', { mode: 'json' })
      .$type<TujumanGuessRow[]>()
      .notNull()
      .$defaultFn(() => []),
    solutionLemma: text('solution_lemma'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('petakate_plays_puzzle_viewer_uidx').on(t.puzzleId, t.viewerKey),
    index('petakate_plays_viewer_idx').on(t.viewerKey),
  ],
);

/** Idempotency tebakan (retry / double tap). */
export const tujumanGuesses = sqliteTable(
  'petakate_guesses',
  {
    guessId: text('guess_id').primaryKey(),
    playId: text('play_id')
      .notNull()
      .references(() => tujumanPlays.id),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('petakate_guesses_play_idx').on(t.playId)],
);

/**
 * Tebakan Tujuman yang belum ada di kamus published.
 * Sumber kandidat lemma; cek antrian usulan via denorm pending.
 */
export const tujumanDictMisses = sqliteTable(
  'petakate_dict_misses',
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
    samplePuzzleId: text('sample_puzzle_id'),
    firstSeenAt: integer('first_seen_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    lastSeenAt: integer('last_seen_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('petakate_dict_misses_lemma_uidx').on(t.normalizedLemma),
    index('petakate_dict_misses_pending_idx').on(t.hasPendingContribution),
  ],
);