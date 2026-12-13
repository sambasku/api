-- Migration 0263: reaksi multi-jenis pada pesan chat publik (#456).
CREATE TABLE `chat_reactions` (
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_reactions_user_message_uidx` ON `chat_reactions` (`user_id`,`message_id`);
--> statement-breakpoint
CREATE INDEX `chat_reactions_message_kind_idx` ON `chat_reactions` (`message_id`,`kind`);
--> statement-breakpoint
CREATE INDEX `chat_reactions_message_created_idx` ON `chat_reactions` (`message_id`,`created_at`,`id`);
