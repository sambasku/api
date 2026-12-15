-- Migration 0264: sapaan di feed welcome (user_joined) - teks + stiker, tanpa media.
CREATE TABLE `welcome_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`joined_user_id` text NOT NULL,
	`parent_id` text,
	`user_id` text NOT NULL,
	`body` text NOT NULL,
	`body_original` text,
	`sticker_id` text,
	`status` text DEFAULT 'published' NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	`deleted_at` integer,
	FOREIGN KEY (`joined_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `welcome_comments_joined_status_idx` ON `welcome_comments` (`joined_user_id`,`status`,`id`);
--> statement-breakpoint
CREATE INDEX `welcome_comments_joined_parent_idx` ON `welcome_comments` (`joined_user_id`,`parent_id`,`id`);
--> statement-breakpoint
CREATE INDEX `welcome_comments_parent_created_idx` ON `welcome_comments` (`parent_id`,`created_at`,`id`);
--> statement-breakpoint
CREATE INDEX `welcome_comments_user_status_idx` ON `welcome_comments` (`user_id`,`status`,`id`);
--> statement-breakpoint
CREATE TABLE `welcome_comment_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`comment_id` text NOT NULL,
	`editor_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`comment_id`) REFERENCES `welcome_comments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`editor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `welcome_comment_revisions_comment_idx` ON `welcome_comment_revisions` (`comment_id`,`created_at`);
