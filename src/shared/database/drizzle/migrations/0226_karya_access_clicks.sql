CREATE TABLE `karya_access_clicks` (
	`karya_id` text NOT NULL,
	`day` text NOT NULL,
	`viewer_key` text NOT NULL,
	`access_kind` text NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`karya_id`, `day`, `viewer_key`, `access_kind`),
	FOREIGN KEY (`karya_id`) REFERENCES `karyas`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `karya_access_clicks_day_idx` ON `karya_access_clicks` (`day`);