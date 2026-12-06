CREATE TABLE `bj_clans` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`name` text NOT NULL,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_clans_tree_rev` ON `bj_clans` (`tree_id`, `rev`);
--> statement-breakpoint
CREATE TABLE `bj_person_clans` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`person_id` text NOT NULL,
	`clan_id` text NOT NULL,
	`acquired_kind` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_person_clans_tree_rev` ON `bj_person_clans` (`tree_id`, `rev`);
