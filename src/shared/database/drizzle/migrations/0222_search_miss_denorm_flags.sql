-- Migration 0222: denorm is_fulfilled + has_pending_contribution (Dicari warga / hot searched).
ALTER TABLE `search_misses` ADD `is_fulfilled` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `search_misses` ADD `has_pending_contribution` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- Backfill fulfilled (lemma): published word lemma match OR variant form match.
UPDATE `search_misses`
SET `is_fulfilled` = 1
WHERE `deleted_at` IS NULL
  AND `direction` <> 'translation'
  AND (
    EXISTS (
      SELECT 1 FROM `words` w
      WHERE lower(w.`lemma`) = `search_misses`.`term`
        AND w.`status` = 'published'
        AND w.`deleted_at` IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM `word_variants` v
      INNER JOIN `words` w ON w.`id` = v.`word_id`
      WHERE lower(trim(v.`form`)) = `search_misses`.`term`
        AND v.`deleted_at` IS NULL
        AND w.`status` = 'published'
        AND w.`deleted_at` IS NULL
    )
  );
--> statement-breakpoint
UPDATE `search_misses`
SET `is_fulfilled` = 1
WHERE `deleted_at` IS NULL
  AND `direction` = 'translation'
  AND EXISTS (
    SELECT 1 FROM `meaning_translations` mt
    INNER JOIN `meanings` m ON m.`id` = mt.`meaning_id` AND m.`deleted_at` IS NULL
    INNER JOIN `words` w ON w.`id` = m.`word_id`
    WHERE lower(trim(mt.`translation_text`)) = `search_misses`.`term`
      AND w.`status` = 'published'
      AND w.`deleted_at` IS NULL
      AND mt.`deleted_at` IS NULL
  );
--> statement-breakpoint
UPDATE `search_misses`
SET `has_pending_contribution` = 1
WHERE `deleted_at` IS NULL
  AND EXISTS (
    SELECT 1 FROM `contributions` c
    WHERE c.`search_miss_id` = `search_misses`.`id`
      AND c.`status` = 'pending'
      AND c.`deleted_at` IS NULL
  );
--> statement-breakpoint
CREATE INDEX `search_misses_public_list_idx`
  ON `search_misses` (`is_visible`, `is_fulfilled`, `has_pending_contribution`, `hit_count`, `id`);
--> statement-breakpoint
CREATE INDEX `search_misses_hot_searched_idx`
  ON `search_misses` (`is_visible`, `is_fulfilled`, `has_pending_contribution`, `last_searched_at`, `hit_count`);
