-- Migration 0254: reaksi multi-jenis pada Jinye OP (#428).
CREATE TABLE `jinye_reactions` (
	`id` text PRIMARY KEY NOT NULL,
	`jinye_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`jinye_id`) REFERENCES `jinye`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jinye_reactions_user_jinye_uidx` ON `jinye_reactions` (`user_id`,`jinye_id`);
--> statement-breakpoint
CREATE INDEX `jinye_reactions_jinye_kind_idx` ON `jinye_reactions` (`jinye_id`,`kind`);
--> statement-breakpoint
CREATE INDEX `jinye_reactions_jinye_created_idx` ON `jinye_reactions` (`jinye_id`,`created_at`,`id`);