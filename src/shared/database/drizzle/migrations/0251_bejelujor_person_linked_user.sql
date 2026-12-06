ALTER TABLE `bj_persons` ADD `linked_user_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_bj_persons_linked_user` ON `bj_persons` (`tree_id`,`linked_user_id`) WHERE `linked_user_id` IS NOT NULL AND `deleted_at` IS NULL;
