ALTER TABLE `merangkai_sessions` ADD `daily_date` text;
--> statement-breakpoint
ALTER TABLE `merangkai_sessions` ADD `refill_style` text DEFAULT 'replace' NOT NULL;
--> statement-breakpoint
CREATE INDEX `merangkai_sessions_daily_viewer_idx` ON `merangkai_sessions` (`daily_date`,`viewer_key`);
--> statement-breakpoint
CREATE TABLE `merangkai_daily_boards` (
	`daily_date` text PRIMARY KEY NOT NULL,
	`board_json` text NOT NULL,
	`private_state_json` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `merangkai_daily_leaderboard` (
	`id` text PRIMARY KEY NOT NULL,
	`daily_date` text NOT NULL,
	`viewer_key` text NOT NULL,
	`user_id` text,
	`found_count` integer NOT NULL,
	`seconds_remaining` integer NOT NULL,
	`status` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merangkai_daily_lb_date_viewer_uidx` ON `merangkai_daily_leaderboard` (`daily_date`,`viewer_key`);
--> statement-breakpoint
CREATE INDEX `merangkai_daily_lb_date_rank_idx` ON `merangkai_daily_leaderboard` (`daily_date`,`found_count`,`seconds_remaining`);