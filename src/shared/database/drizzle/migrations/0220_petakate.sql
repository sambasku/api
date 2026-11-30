-- Migration 0220: Petakate harian + latihan (plays, guesses, history).
CREATE TABLE `petakate_history` (
  `word_id` text PRIMARY KEY NOT NULL REFERENCES `words`(`id`),
  `used_on` text NOT NULL,
  `round` integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE `petakate_plays` (
  `id` text PRIMARY KEY NOT NULL,
  `puzzle_id` text NOT NULL,
  `viewer_key` text NOT NULL,
  `mode` text NOT NULL,
  `daily_date` text,
  `remaining` integer NOT NULL DEFAULT 6,
  `status` text NOT NULL DEFAULT 'in_progress',
  `guesses_json` text NOT NULL DEFAULT '[]',
  `solution_lemma` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `petakate_plays_puzzle_viewer_uidx` ON `petakate_plays` (`puzzle_id`, `viewer_key`);
--> statement-breakpoint
CREATE INDEX `petakate_plays_viewer_idx` ON `petakate_plays` (`viewer_key`);
--> statement-breakpoint
CREATE TABLE `petakate_guesses` (
  `guess_id` text PRIMARY KEY NOT NULL,
  `play_id` text NOT NULL REFERENCES `petakate_plays`(`id`),
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `petakate_guesses_play_idx` ON `petakate_guesses` (`play_id`);