-- Partial index timeline profil publik (api#142 #3).
-- Predikat = filter listPublicByActor visitor: hidden null + public.
-- Tanpa `superseded_at IS NULL` - profil tetap memuat superseded (#56).
-- SQLite seek (actor_id, occurred_at, id) hanya pada baris publik.
CREATE INDEX `activity_events_public_actor_feed_idx`
ON `activity_events` (`actor_id`, `occurred_at`, `id`)
WHERE `hidden_at` IS NULL
  AND `visibility` = 'public';
