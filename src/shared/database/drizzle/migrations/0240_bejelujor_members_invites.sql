-- Phase 5 Bejelujur: undangan anggota + soft-revoke.
ALTER TABLE `bj_tree_members` ADD COLUMN `invited_by` text;
--> statement-breakpoint
ALTER TABLE `bj_tree_members` ADD COLUMN `revoked_at` text;
--> statement-breakpoint
CREATE TABLE `bj_tree_invites` (
	`token` text PRIMARY KEY NOT NULL,
	`tree_id` text NOT NULL,
	`role` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_tree_invites_tree` ON `bj_tree_invites` (`tree_id`);
