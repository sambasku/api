CREATE TABLE `user_follows` (
	`follower_id` text NOT NULL,
	`followee_id` text NOT NULL,
	`notify_bekesah` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`follower_id`, `followee_id`),
	FOREIGN KEY (`follower_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`followee_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `user_follows_follower_created_idx` ON `user_follows` (`follower_id`, `created_at`, `followee_id`);
--> statement-breakpoint
CREATE INDEX `user_follows_followee_created_idx` ON `user_follows` (`followee_id`, `created_at`, `follower_id`);
