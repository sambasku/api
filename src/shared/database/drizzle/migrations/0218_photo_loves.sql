-- Migration 0218: love foto UGC (mirror kunci photo_comments).
CREATE TABLE `photo_loves` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`),
  `photo_kind` text NOT NULL,
  `photo_ref` text NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `photo_loves_user_photo_uidx` ON `photo_loves` (`user_id`, `photo_kind`, `photo_ref`);
--> statement-breakpoint
CREATE INDEX `photo_loves_photo_idx` ON `photo_loves` (`photo_kind`, `photo_ref`);
