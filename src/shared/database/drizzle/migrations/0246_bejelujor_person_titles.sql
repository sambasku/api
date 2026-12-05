CREATE TABLE `bj_person_titles` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`person_id` text NOT NULL,
	`title` text NOT NULL,
	`granted_by` text,
	`note` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`date_text` text,
	`date_kind` text,
	`date_from` text,
	`date_to` text,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_person_titles_tree_rev` ON `bj_person_titles` (`tree_id`, `rev`);
