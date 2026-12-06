ALTER TABLE `bj_tree_invites` ADD `invitee_user_id` text;--> statement-breakpoint
CREATE INDEX `idx_bj_tree_invites_invitee` ON `bj_tree_invites` (`invitee_user_id`) WHERE `invitee_user_id` IS NOT NULL AND `revoked_at` IS NULL;
