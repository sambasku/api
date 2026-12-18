-- Partial index feed beranda/profil publik (api#142 #1).
-- Predikat = filter selectVisible home: hidden null, public, not superseded.
-- SQLite hanya walk baris yang lolos - kurangi high-read sebelum 33 LEFT JOIN.
CREATE INDEX `activity_events_public_feed_idx`
ON `activity_events` (`occurred_at`, `id`)
WHERE `hidden_at` IS NULL
  AND `visibility` = 'public'
  AND `superseded_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `activity_events_public_kind_feed_idx`
ON `activity_events` (`kind`, `occurred_at`, `id`)
WHERE `hidden_at` IS NULL
  AND `visibility` = 'public'
  AND `superseded_at` IS NULL;
