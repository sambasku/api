-- Migration 0260: reaksi multi-jenis pada pantun OP + balasan.
-- Reaction mulai kosong; vote pantun/pantun_reply dibuang (tanpa migrate).
CREATE TABLE `pantun_reactions` (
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
CREATE UNIQUE INDEX `pantun_reactions_user_target_uidx` ON `pantun_reactions` (`user_id`,`target_type`,`target_id`);
--> statement-breakpoint
CREATE INDEX `pantun_reactions_target_kind_idx` ON `pantun_reactions` (`target_type`,`target_id`,`kind`);
--> statement-breakpoint
CREATE INDEX `pantun_reactions_target_created_idx` ON `pantun_reactions` (`target_type`,`target_id`,`created_at`,`id`);
--> statement-breakpoint
DELETE FROM `votes` WHERE `entity_type` IN ('pantun', 'pantun_reply');
