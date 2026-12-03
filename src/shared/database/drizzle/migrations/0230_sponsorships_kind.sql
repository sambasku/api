ALTER TABLE `sponsorships` ADD `kind` text DEFAULT 'perorangan' NOT NULL;--> statement-breakpoint
CREATE INDEX `sponsorships_kind_idx` ON `sponsorships` (`kind`);--> statement-breakpoint
UPDATE `sponsorships` SET `kind` = 'usaha' WHERE `usaha_id` IS NOT NULL;
