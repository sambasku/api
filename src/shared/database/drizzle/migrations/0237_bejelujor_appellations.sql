CREATE TABLE `bj_person_appellations` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`person_id` text NOT NULL,
	`value` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_person_appellations_tree_rev` ON `bj_person_appellations` (`tree_id`, `rev`);
