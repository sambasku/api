-- Tautan publik read-only silsilah Bejelujor (Phase 5F).
CREATE TABLE `bj_public_shares` (
	`slug` text PRIMARY KEY NOT NULL,
	`tree_id` text NOT NULL,
	`include_living` integer DEFAULT 0 NOT NULL,
	`rev_at_publish` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`revoked_at` text,
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_bj_public_shares_tree` ON `bj_public_shares` (`tree_id`);
