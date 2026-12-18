CREATE TABLE `bekesah_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`bekesah_id` text NOT NULL,
	`user_id` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`body_original` text,
	`status` text DEFAULT 'published' NOT NULL,
	`taken_down_by` text,
	`taken_down_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`bekesah_id`) REFERENCES `bekesah`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`taken_down_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `bekesah_comments_status_check` CHECK(`status` in ('published', 'deleted_by_author', 'taken_down'))
);
--> statement-breakpoint
CREATE INDEX `bekesah_comments_post_created_idx` ON `bekesah_comments` (`bekesah_id`,`created_at`,`id`);
--> statement-breakpoint
CREATE INDEX `bekesah_comments_published_idx` ON `bekesah_comments` (`bekesah_id`,`created_at`,`id`) WHERE `status` = 'published';
--> statement-breakpoint
CREATE TABLE `bekesah_reactions` (
	`id` text PRIMARY KEY NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `bekesah_reactions_target_check` CHECK(`target_type` in ('bekesah', 'bekesah_comment')),
	CONSTRAINT `bekesah_reactions_kind_check` CHECK(`kind` in ('love', 'haha', 'wow', 'sad', 'support'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bekesah_reactions_user_target_uidx` ON `bekesah_reactions` (`user_id`,`target_type`,`target_id`);
--> statement-breakpoint
CREATE INDEX `bekesah_reactions_target_kind_idx` ON `bekesah_reactions` (`target_type`,`target_id`,`kind`);
--> statement-breakpoint
CREATE UNIQUE INDEX `bekesah_plain_repost_uidx` ON `bekesah` (`user_id`,`repost_of_id`) WHERE `repost_of_id` is not null AND `status` = 'published';
