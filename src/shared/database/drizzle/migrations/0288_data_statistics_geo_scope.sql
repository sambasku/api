ALTER TABLE `data_statistics` ADD `geo_scope` text DEFAULT 'kecamatan' NOT NULL;
--> statement-breakpoint
ALTER TABLE `data_statistics` ADD `output_kind` text DEFAULT 'chart' NOT NULL;
--> statement-breakpoint
CREATE INDEX `data_statistics_geo_scope_enabled_idx` ON `data_statistics` (`geo_scope`,`enabled`);