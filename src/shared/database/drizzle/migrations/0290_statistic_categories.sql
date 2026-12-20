CREATE TABLE `statistic_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`label` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `statistic_categories_slug_uidx` ON `statistic_categories` (`slug`);
--> statement-breakpoint
ALTER TABLE `data_statistics` ADD `category_id` text REFERENCES statistic_categories(id);
--> statement-breakpoint
CREATE INDEX `data_statistics_category_enabled_idx` ON `data_statistics` (`category_id`,`enabled`);