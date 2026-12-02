CREATE TABLE `app_sessions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text REFERENCES `users`(`id`),
  `device_id` text NOT NULL,
  `started_at` integer NOT NULL,
  `ended_at` integer NOT NULL,
  `duration_sec` integer NOT NULL,
  `platform` text NOT NULL,
  `app_version` text,
  `app_flavor` text,
  `date_wib` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `app_sessions_started_at_idx` ON `app_sessions` (`started_at`);
--> statement-breakpoint
CREATE INDEX `app_sessions_user_started_idx` ON `app_sessions` (`user_id`, `started_at`);
--> statement-breakpoint
CREATE INDEX `app_sessions_date_wib_idx` ON `app_sessions` (`date_wib`);
--> statement-breakpoint
CREATE INDEX `app_sessions_device_started_idx` ON `app_sessions` (`device_id`, `started_at`);
--> statement-breakpoint
CREATE TABLE `app_engagement_daily` (
  `date_wib` text PRIMARY KEY NOT NULL,
  `dau` integer DEFAULT 0 NOT NULL,
  `sessions` integer DEFAULT 0 NOT NULL,
  `total_duration_sec` integer DEFAULT 0 NOT NULL,
  `login_sessions` integer DEFAULT 0 NOT NULL,
  `anonymous_sessions` integer DEFAULT 0 NOT NULL
);