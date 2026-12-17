CREATE TABLE `statistic_views` (
	`statistic_id` text NOT NULL,
	`day` text NOT NULL,
	`viewer_key` text NOT NULL,
	`count` integer NOT NULL DEFAULT 1,
	PRIMARY KEY(`statistic_id`, `day`, `viewer_key`),
	FOREIGN KEY (`statistic_id`) REFERENCES `data_statistics`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `statistic_views_day_idx` ON `statistic_views` (`day`);
