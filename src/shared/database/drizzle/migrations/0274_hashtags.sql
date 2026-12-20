CREATE TABLE `hashtags` (
  `id` text PRIMARY KEY NOT NULL,
  `tag` text NOT NULL,
  `created_at` integer NOT NULL,
  `blocked_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hashtags_tag_uidx` ON `hashtags` (`tag`);
--> statement-breakpoint
CREATE TABLE `hashtag_uses` (
  `id` text PRIMARY KEY NOT NULL,
  `hashtag_id` text NOT NULL,
  `source_kind` text NOT NULL,
  `source_id` text NOT NULL,
  `author_id` text NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`hashtag_id`) REFERENCES `hashtags`(`id`) ON UPDATE no action ON DELETE no action,
  FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hashtag_uses_source_tag_uidx`
  ON `hashtag_uses` (`source_kind`, `source_id`, `hashtag_id`);
--> statement-breakpoint
CREATE INDEX `hashtag_uses_tag_created_idx`
  ON `hashtag_uses` (`hashtag_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `hashtag_uses_author_tag_idx`
  ON `hashtag_uses` (`author_id`, `hashtag_id`, `created_at`);
--> statement-breakpoint
CREATE TABLE `hashtag_trending` (
  `generation` integer NOT NULL,
  `hashtag_id` text NOT NULL,
  `tag` text NOT NULL,
  `score` real NOT NULL,
  `recent_authors` integer NOT NULL,
  `computed_at` integer NOT NULL,
  PRIMARY KEY(`generation`, `hashtag_id`)
);
--> statement-breakpoint
CREATE INDEX `hashtag_trending_gen_score_idx`
  ON `hashtag_trending` (`generation`, `score`);