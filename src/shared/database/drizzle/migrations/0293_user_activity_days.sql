-- Hari aktif streak per user (WIB). Mengisi aksi yang tidak punya activity_events
-- (verifikasi, koreksi, kirim media/usulan eksplorasi, dst). Satu baris per hari.
CREATE TABLE `user_activity_days` (
	`user_id` text NOT NULL,
	`day_key` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `day_key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
