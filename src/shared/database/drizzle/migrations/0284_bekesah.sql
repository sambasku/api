CREATE TABLE `bekesah` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`body_markdown` text DEFAULT '' NOT NULL,
	`body_original` text,
	`status` text DEFAULT 'published' NOT NULL,
	`repost_of_id` text,
	`lat` real,
	`lng` real,
	`location_label` text,
	`comment_count` integer DEFAULT 0 NOT NULL,
	`repost_count` integer DEFAULT 0 NOT NULL,
	`reaction_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `bekesah_status_check` CHECK(`status` in ('published', 'deleted_by_author', 'taken_down'))
);
--> statement-breakpoint
CREATE INDEX `bekesah_user_created_idx` ON `bekesah` (`user_id`,`created_at`,`id`);
--> statement-breakpoint
CREATE INDEX `bekesah_status_created_idx` ON `bekesah` (`status`,`created_at`,`id`);
--> statement-breakpoint
CREATE INDEX `bekesah_published_user_created_idx` ON `bekesah` (`user_id`,`created_at`,`id`) WHERE `status` = 'published';
