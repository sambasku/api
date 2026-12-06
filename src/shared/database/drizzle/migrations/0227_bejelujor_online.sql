CREATE TABLE `bj_trees` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`rev` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `bj_tree_members` (
	`tree_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`joined_at` text NOT NULL,
	PRIMARY KEY(`tree_id`, `user_id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_tree_members_user` ON `bj_tree_members` (`user_id`);
--> statement-breakpoint
CREATE TABLE `bj_persons` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`name` text,
	`sex` text DEFAULT 'U' NOT NULL,
	`is_living` integer,
	`notes` text,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_persons_tree_rev` ON `bj_persons` (`tree_id`, `rev`);
--> statement-breakpoint
CREATE TABLE `bj_families` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`partner1_id` text,
	`partner2_id` text,
	`relation_status` text,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_families_tree_rev` ON `bj_families` (`tree_id`, `rev`);
--> statement-breakpoint
CREATE TABLE `bj_family_children` (
	`tree_id` text NOT NULL,
	`family_id` text NOT NULL,
	`person_id` text NOT NULL,
	`pedigree` text DEFAULT 'birth' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `family_id`, `person_id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_family_children_tree_rev` ON `bj_family_children` (`tree_id`, `rev`);
--> statement-breakpoint
CREATE TABLE `bj_events` (
	`id` text NOT NULL,
	`tree_id` text NOT NULL,
	`person_id` text,
	`family_id` text,
	`type` text NOT NULL,
	`date_text` text,
	`place` text,
	`updated_at` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_by` text,
	`deleted_at` text,
	PRIMARY KEY(`tree_id`, `id`),
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_events_tree_rev` ON `bj_events` (`tree_id`, `rev`);
--> statement-breakpoint
CREATE TABLE `bj_applied_ops` (
	`op_id` text PRIMARY KEY NOT NULL,
	`tree_id` text NOT NULL,
	`rev` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`tree_id`) REFERENCES `bj_trees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_bj_applied_ops_tree` ON `bj_applied_ops` (`tree_id`);
