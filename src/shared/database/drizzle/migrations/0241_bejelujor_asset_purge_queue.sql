-- Antrean purge aset Cloudinary Bejelujor (Action GitHub menyusul).
CREATE TABLE `bj_asset_purge_queue` (
	`id` text PRIMARY KEY NOT NULL,
	`tree_id` text NOT NULL,
	`public_id_prefix` text NOT NULL,
	`created_at` text NOT NULL,
	`purged_at` text
);
--> statement-breakpoint
CREATE INDEX `idx_bj_asset_purge_pending` ON `bj_asset_purge_queue` (`created_at`) WHERE `purged_at` IS NULL;
