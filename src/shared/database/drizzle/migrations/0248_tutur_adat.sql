CREATE TABLE `tutur_adat_categories` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `status` text DEFAULT 'published' NOT NULL,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer
);
--> statement-breakpoint
CREATE INDEX `tutur_adat_categories_status_idx` ON `tutur_adat_categories` (`status`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_categories_sort_idx` ON `tutur_adat_categories` (`sort_order`);
--> statement-breakpoint
CREATE TABLE `tutur_adat_tags` (
  `id` text PRIMARY KEY NOT NULL,
  `slug` text NOT NULL,
  `name` text NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tutur_adat_tags_slug_uidx` ON `tutur_adat_tags` (`slug`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_tags_name_idx` ON `tutur_adat_tags` (`name`);
--> statement-breakpoint
CREATE TABLE `tutur_adat_entries` (
  `id` text PRIMARY KEY NOT NULL,
  `slug` text NOT NULL,
  `title` text NOT NULL,
  `body_md` text NOT NULL,
  `body_text` text DEFAULT '' NOT NULL,
  `category_id` text NOT NULL,
  `created_by` text NOT NULL,
  `status` text DEFAULT 'draft' NOT NULL,
  `published_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer,
  `deleted_at` integer,
  `deleted_by` text,
  FOREIGN KEY (`category_id`) REFERENCES `tutur_adat_categories`(`id`) ON UPDATE no action ON DELETE no action,
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
  FOREIGN KEY (`deleted_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tutur_adat_entries_slug_uidx` ON `tutur_adat_entries` (`slug`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_entries_category_idx` ON `tutur_adat_entries` (`category_id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_entries_status_idx` ON `tutur_adat_entries` (`status`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_entries_status_published_idx` ON `tutur_adat_entries` (`status`,`published_at`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_entries_created_by_idx` ON `tutur_adat_entries` (`created_by`);
--> statement-breakpoint
CREATE TABLE `tutur_adat_entry_tags` (
  `entry_id` text NOT NULL,
  `tag_id` text NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`entry_id`) REFERENCES `tutur_adat_entries`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`tag_id`) REFERENCES `tutur_adat_tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tutur_adat_entry_tags_entry_idx` ON `tutur_adat_entry_tags` (`entry_id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_entry_tags_tag_idx` ON `tutur_adat_entry_tags` (`tag_id`);
--> statement-breakpoint
CREATE TABLE `tutur_adat_contributions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `kind` text NOT NULL,
  `entry_id` text,
  `payload_json` text NOT NULL,
  `base_updated_at` integer,
  `status` text DEFAULT 'pending' NOT NULL,
  `result_entry_id` text,
  `revision_note` text,
  `reject_reason_code` text,
  `reject_reason_text` text,
  `created_at` integer NOT NULL,
  `updated_at` integer,
  `reviewed_at` integer,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
  FOREIGN KEY (`entry_id`) REFERENCES `tutur_adat_entries`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tutur_adat_contributions_user_status_idx` ON `tutur_adat_contributions` (`user_id`,`status`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_contributions_status_created_idx` ON `tutur_adat_contributions` (`status`,`created_at`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_contributions_entry_idx` ON `tutur_adat_contributions` (`entry_id`,`status`);
--> statement-breakpoint
CREATE UNIQUE INDEX `tutur_adat_contributions_active_edit_uidx` ON `tutur_adat_contributions` (`entry_id`,`user_id`) WHERE "tutur_adat_contributions"."kind" = 'edit' and "tutur_adat_contributions"."status" in ('pending','needs_revision');
--> statement-breakpoint
CREATE TABLE `tutur_adat_comments` (
  `id` text PRIMARY KEY NOT NULL,
  `entry_id` text NOT NULL,
  `parent_id` text,
  `user_id` text NOT NULL,
  `body` text NOT NULL,
  `body_original` text,
  `image_url` text,
  `status` text DEFAULT 'published' NOT NULL,
  `reviewed_by` text,
  `reviewed_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer,
  `deleted_at` integer,
  FOREIGN KEY (`entry_id`) REFERENCES `tutur_adat_entries`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
  FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tutur_adat_comments_entry_status_idx` ON `tutur_adat_comments` (`entry_id`,`status`,`id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_comments_entry_parent_idx` ON `tutur_adat_comments` (`entry_id`,`parent_id`,`id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_comments_parent_created_idx` ON `tutur_adat_comments` (`parent_id`,`created_at`,`id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_comments_user_status_idx` ON `tutur_adat_comments` (`user_id`,`status`,`id`);
--> statement-breakpoint
CREATE TABLE `tutur_adat_comment_revisions` (
  `id` text PRIMARY KEY NOT NULL,
  `comment_id` text NOT NULL,
  `editor_id` text NOT NULL,
  `body` text NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`comment_id`) REFERENCES `tutur_adat_comments`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`editor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tutur_adat_comment_revisions_comment_idx` ON `tutur_adat_comment_revisions` (`comment_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `tutur_adat_reports` (
  `id` text PRIMARY KEY NOT NULL,
  `target_type` text NOT NULL,
  `target_id` text NOT NULL,
  `user_id` text NOT NULL,
  `reason_code` text NOT NULL,
  `note` text,
  `status` text DEFAULT 'open' NOT NULL,
  `resolution` text,
  `resolution_note` text,
  `resolved_by` text,
  `resolved_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tutur_adat_reports_status_id_idx` ON `tutur_adat_reports` (`status`,`id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_reports_target_idx` ON `tutur_adat_reports` (`target_type`,`target_id`,`status`);
--> statement-breakpoint
CREATE UNIQUE INDEX `tutur_adat_reports_open_user_uidx` ON `tutur_adat_reports` (`target_type`,`target_id`,`user_id`) WHERE "tutur_adat_reports"."status" = 'open';
--> statement-breakpoint
-- Seed kategori Tutur Adat (id = slug stabil).
INSERT INTO `tutur_adat_categories` (`id`, `name`, `status`, `sort_order`, `created_at`) VALUES
  ('serapah', 'Serapah', 'published', 10, unixepoch()),
  ('pantan', 'Pantan', 'published', 20, unixepoch()),
  ('punji', 'Punji', 'published', 30, unixepoch()),
  ('lainnya', 'Lainnya', 'published', 99, unixepoch())
ON CONFLICT (`id`) DO NOTHING;
--> statement-breakpoint
-- FTS5 trigram untuk pencarian entri (judul + isi polos).
CREATE VIRTUAL TABLE IF NOT EXISTS `tutur_adat_entries_search_fts` USING fts5(
  `text`,
  `owner_id` UNINDEXED,
  tokenize = 'trigram'
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `tutur_adat_entries_search_fts_ai`
AFTER INSERT ON `tutur_adat_entries`
WHEN new.status = 'published'
BEGIN
  INSERT INTO tutur_adat_entries_search_fts (text, owner_id)
  VALUES (new.title || ' ' || new.body_text, new.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `tutur_adat_entries_search_fts_au`
AFTER UPDATE ON `tutur_adat_entries`
BEGIN
  DELETE FROM tutur_adat_entries_search_fts WHERE owner_id = new.id;
  INSERT INTO tutur_adat_entries_search_fts (text, owner_id)
  SELECT new.title || ' ' || new.body_text, new.id
  WHERE new.status = 'published';
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `tutur_adat_entries_search_fts_ad`
AFTER DELETE ON `tutur_adat_entries`
BEGIN
  DELETE FROM tutur_adat_entries_search_fts WHERE owner_id = old.id;
END;
