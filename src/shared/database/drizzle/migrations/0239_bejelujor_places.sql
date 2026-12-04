-- Phase 3 Bejelujur: tempat terstruktur + events.place_id.
CREATE TABLE `bj_places` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`display_name` text NOT NULL,
	`short_label` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`country_code` text,
	`admin1` text,
	`admin2` text,
	`osm_type` text,
	`osm_id` text,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_places_tree_rev` ON `bj_places` (`tree_id`, `rev`);
--> statement-breakpoint
CREATE INDEX `idx_bj_places_osm` ON `bj_places` (`tree_id`, `osm_type`, `osm_id`);
--> statement-breakpoint
ALTER TABLE `bj_events` ADD COLUMN `place_id` text;
