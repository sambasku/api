-- Migration 0221: denormalisasi priority_tier untuk antrean tinjau (#371 / mobile#423).
-- Tier: 0 = tanpa vote, 1 = ada downvote, 2 = hanya upvote / sisa.
ALTER TABLE `contributions` ADD `priority_tier` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `contributions`
SET `priority_tier` = CASE
  WHEN NOT EXISTS (
    SELECT 1 FROM `votes` AS v
    LEFT JOIN `meanings` AS m
      ON `contributions`.`entity_type` = 'word'
     AND m.`word_id` = `contributions`.`entity_id`
     AND m.`deleted_at` IS NULL
    WHERE (
      (
        `contributions`.`entity_type` = 'word'
        AND (
          (v.`entity_type` = 'word' AND v.`entity_id` = `contributions`.`entity_id`)
          OR (v.`entity_type` = 'meaning' AND v.`entity_id` = m.`id`)
        )
      )
      OR (
        `contributions`.`entity_type` <> 'word'
        AND v.`entity_type` = `contributions`.`entity_type`
        AND v.`entity_id` = `contributions`.`entity_id`
      )
    )
  ) THEN 0
  WHEN EXISTS (
    SELECT 1 FROM `votes` AS v
    LEFT JOIN `meanings` AS m
      ON `contributions`.`entity_type` = 'word'
     AND m.`word_id` = `contributions`.`entity_id`
     AND m.`deleted_at` IS NULL
    WHERE v.`value` = -1
      AND (
        (
          `contributions`.`entity_type` = 'word'
          AND (
            (v.`entity_type` = 'word' AND v.`entity_id` = `contributions`.`entity_id`)
            OR (v.`entity_type` = 'meaning' AND v.`entity_id` = m.`id`)
          )
        )
        OR (
          `contributions`.`entity_type` <> 'word'
          AND v.`entity_type` = `contributions`.`entity_type`
          AND v.`entity_id` = `contributions`.`entity_id`
        )
      )
  ) THEN 1
  ELSE 2
END
WHERE `status` = 'pending' AND `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `contributions_status_tier_id_idx` ON `contributions` (`status`, `priority_tier`, `id`);
