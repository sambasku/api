CREATE TABLE `voice_kick_denials` (
	`user_id` text PRIMARY KEY NOT NULL,
	`denied_until` integer NOT NULL,
	`kicked_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`kicked_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `voice_kick_denials_until_idx` ON `voice_kick_denials` (`denied_until`);
