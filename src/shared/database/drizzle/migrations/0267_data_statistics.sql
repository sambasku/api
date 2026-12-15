CREATE TABLE `data_providers` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `url` text NOT NULL,
  `logo_url` text,
  `description` text,
  `created_at` integer NOT NULL,
  `updated_at` integer
);
--> statement-breakpoint
CREATE TABLE `data_statistics` (
  `id` text PRIMARY KEY NOT NULL,
  `slug` text NOT NULL,
  `provider_id` text NOT NULL,
  `enabled` integer DEFAULT 0 NOT NULL,
  `chart_type` text NOT NULL,
  `map_version` integer DEFAULT 1 NOT NULL,
  `source_adapter` text NOT NULL,
  `source_url` text NOT NULL,
  `rows_path` text DEFAULT 'data' NOT NULL,
  `metadata_title` text NOT NULL,
  `title_template` text NOT NULL,
  `ast_json` text NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer,
  FOREIGN KEY (`provider_id`) REFERENCES `data_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `data_statistics_slug_uidx` ON `data_statistics` (`slug`);
--> statement-breakpoint
CREATE INDEX `data_statistics_provider_idx` ON `data_statistics` (`provider_id`);
--> statement-breakpoint
CREATE INDEX `data_statistics_enabled_idx` ON `data_statistics` (`enabled`);
