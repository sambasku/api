-- Migration 0261: reaksi multi-jenis pada komentar lintas surface (#457).
-- Reaction mulai kosong; vote comment-* dibuang di tahap belakangan (tanpa migrate ke emoji).
CREATE TABLE `comment_reactions` (
	`id` text PRIMARY KEY NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `comment_reactions_user_target_uidx` ON `comment_reactions` (`user_id`,`target_type`,`target_id`);
--> statement-breakpoint
CREATE INDEX `comment_reactions_target_kind_idx` ON `comment_reactions` (`target_type`,`target_id`,`kind`);
--> statement-breakpoint
CREATE INDEX `comment_reactions_target_created_idx` ON `comment_reactions` (`target_type`,`target_id`,`created_at`,`id`);
