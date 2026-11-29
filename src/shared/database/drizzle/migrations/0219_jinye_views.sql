-- Migration 0219: seen status circle Jinye (viewer x jinye) untuk sorting unread/seen.
CREATE TABLE `jinye_views` (
  `id` text PRIMARY KEY NOT NULL,
  `viewer_id` text NOT NULL REFERENCES `users`(`id`),
  `jinye_id` text NOT NULL REFERENCES `jinye`(`id`),
  `seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jinye_views_viewer_jinye_uidx` ON `jinye_views` (`viewer_id`, `jinye_id`);
--> statement-breakpoint
CREATE INDEX `jinye_views_jinye_seen_idx` ON `jinye_views` (`jinye_id`, `seen_at`);
--> statement-breakpoint
CREATE INDEX `jinye_views_seen_at_idx` ON `jinye_views` (`seen_at`);
