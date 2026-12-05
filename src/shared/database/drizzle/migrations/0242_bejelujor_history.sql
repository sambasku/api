-- Audit trail push Bejelujor (Phase 5A). Satu baris per op applied.
CREATE TABLE `bj_history` (
	`id` text PRIMARY KEY NOT NULL,
	`tree_id` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text NOT NULL,
	`rev` integer NOT NULL,
	`op` text NOT NULL,
	`before_json` text,
	`after_json` text,
	`actor_user_id` text NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_bj_history_entity` ON `bj_history` (`tree_id`,`entity`,`entity_id`,`rev`);
--> statement-breakpoint
CREATE INDEX `idx_bj_history_actor` ON `bj_history` (`tree_id`,`actor_user_id`,`at`);
