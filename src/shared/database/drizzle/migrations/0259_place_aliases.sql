-- Migration 0259: nama alternatif wisata untuk search indexed (#451).
CREATE TABLE `place_aliases` (
	`id` text PRIMARY KEY NOT NULL,
	`place_id` text NOT NULL,
	`name` text NOT NULL,
	`name_normalized` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `place_aliases_place_norm_uidx` ON `place_aliases` (`place_id`,`name_normalized`);
--> statement-breakpoint
CREATE INDEX `place_aliases_name_normalized_idx` ON `place_aliases` (`name_normalized`);
--> statement-breakpoint
CREATE INDEX `place_aliases_place_id_idx` ON `place_aliases` (`place_id`);
