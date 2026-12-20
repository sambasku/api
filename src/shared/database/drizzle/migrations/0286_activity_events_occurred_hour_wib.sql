-- Jam WIB materialize untuk filter feed auth category=all (join-hour).
-- Backfill: ((unix_sec + 7h) % 86400) / 3600 == wibHour() di app-engagement.
ALTER TABLE `activity_events` ADD `occurred_hour_wib` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `activity_events`
SET `occurred_hour_wib` = ((`occurred_at` + 25200) % 86400) / 3600;
--> statement-breakpoint
-- Partial index mirror 0278: seek (hour, occurred_at, id) pada baris publik home.
CREATE INDEX `activity_events_public_hour_feed_idx`
ON `activity_events` (`occurred_hour_wib`, `occurred_at`, `id`)
WHERE `hidden_at` IS NULL
  AND `visibility` = 'public'
  AND `superseded_at` IS NULL;
