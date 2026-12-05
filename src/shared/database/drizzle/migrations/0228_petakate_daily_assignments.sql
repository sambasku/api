-- Migration 0228: puzzle harian Petakate per viewer (mobile#431).
CREATE TABLE `petakate_daily_assignments` (
  `viewer_key` text NOT NULL,
  `daily_date` text NOT NULL,
  `puzzle_id` text NOT NULL,
  `word_id` text NOT NULL REFERENCES `words`(`id`),
  `round` integer NOT NULL,
  `snapshot_json` text NOT NULL,
  PRIMARY KEY (`viewer_key`, `daily_date`)
);
--> statement-breakpoint
CREATE INDEX `petakate_daily_assignments_date_idx` ON `petakate_daily_assignments` (`daily_date`);
