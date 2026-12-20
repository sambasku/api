-- Partial index circles / latest-per-user (api#142 #9).
-- Predikat = published; seek (user_id, created_at, id) tanpa scan draft/takedown.
CREATE INDEX `jinye_public_user_created_idx`
ON `jinye` (`user_id`, `created_at`, `id`)
WHERE `status` = 'published';
