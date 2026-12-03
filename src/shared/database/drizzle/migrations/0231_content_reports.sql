CREATE TABLE `content_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`user_id` text NOT NULL,
	`reason_code` text NOT NULL,
	`note` text,
	`target_snapshot` text,
	`status` text DEFAULT 'open' NOT NULL,
	`resolution` text,
	`resolution_note` text,
	`resolved_by` text,
	`resolved_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `content_reports_status_id_idx` ON `content_reports` (`status`,`id`);
--> statement-breakpoint
CREATE INDEX `content_reports_target_idx` ON `content_reports` (`target_type`,`target_id`,`status`);
--> statement-breakpoint
CREATE UNIQUE INDEX `content_reports_open_user_uidx` ON `content_reports` (`target_type`,`target_id`,`user_id`) WHERE `status` = 'open';
