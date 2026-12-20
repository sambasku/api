ALTER TABLE `hashtags` ADD `created_by` text;
--> statement-breakpoint
CREATE INDEX `hashtags_creator_created_idx` ON `hashtags` (`created_by`, `created_at`);
--> statement-breakpoint
CREATE TABLE `hashtag_quota_events` (
  `id` text PRIMARY KEY NOT NULL,
  `author_id` text NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `hashtag_quota_events_author_created_idx`
  ON `hashtag_quota_events` (`author_id`, `created_at`);
