CREATE TABLE `merangkai_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`viewer_key` text NOT NULL,
	`mode` text NOT NULL,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`board_json` text NOT NULL,
	`found_json` text DEFAULT '[]' NOT NULL,
	`private_state_json` text NOT NULL,
	`target_count` integer,
	`ends_at` integer,
	`combo_streak` integer DEFAULT 0 NOT NULL,
	`last_word_at` integer,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `merangkai_sessions_viewer_idx` ON `merangkai_sessions` (`viewer_key`);
--> statement-breakpoint
CREATE INDEX `merangkai_sessions_status_idx` ON `merangkai_sessions` (`status`);
--> statement-breakpoint
CREATE TABLE `merangkai_submits` (
	`submit_id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`response_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `merangkai_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `merangkai_submits_session_idx` ON `merangkai_submits` (`session_id`);
--> statement-breakpoint
CREATE TABLE `merangkai_dict_misses` (
	`id` text PRIMARY KEY NOT NULL,
	`normalized_lemma` text NOT NULL,
	`hit_count` integer DEFAULT 1 NOT NULL,
	`has_pending_contribution` integer DEFAULT false NOT NULL,
	`pending_contribution_id` text,
	`sample_session_id` text,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merangkai_dict_misses_lemma_uidx` ON `merangkai_dict_misses` (`normalized_lemma`);
--> statement-breakpoint
CREATE INDEX `merangkai_dict_misses_pending_idx` ON `merangkai_dict_misses` (`has_pending_contribution`);