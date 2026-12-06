-- Kategori Syair (urut sebelum Lainnya).
INSERT INTO `tutur_adat_categories` (`id`, `name`, `status`, `sort_order`, `created_at`)
VALUES ('syair', 'Syair', 'published', 40, unixepoch())
ON CONFLICT(`id`) DO UPDATE SET
  `name` = excluded.`name`,
  `status` = excluded.`status`,
  `sort_order` = excluded.`sort_order`;
--> statement-breakpoint
-- Pastikan Lainnya selalu terakhir di katalog.
UPDATE `tutur_adat_categories`
SET `sort_order` = 99
WHERE `id` = 'lainnya';
