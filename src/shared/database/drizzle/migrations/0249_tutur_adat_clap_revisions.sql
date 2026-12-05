CREATE TABLE `tutur_adat_entry_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL,
	`editor_id` text NOT NULL,
	`contribution_id` text,
	`title` text NOT NULL,
	`body_md` text NOT NULL,
	`category_id` text NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`change_note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `tutur_adat_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`editor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tutur_adat_entry_revisions_entry_created_idx` ON `tutur_adat_entry_revisions` (`entry_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `tutur_adat_claps` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`entry_id` text NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entry_id`) REFERENCES `tutur_adat_entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tutur_adat_claps_user_entry_uidx` ON `tutur_adat_claps` (`user_id`,`entry_id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_claps_entry_idx` ON `tutur_adat_claps` (`entry_id`);
--> statement-breakpoint
CREATE INDEX `tutur_adat_claps_user_idx` ON `tutur_adat_claps` (`user_id`,`id`);
