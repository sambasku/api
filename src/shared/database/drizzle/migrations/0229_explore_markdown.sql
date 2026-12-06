-- Migration 0229: Markdown eksplorasi - layanans.description & cuisines.ingredients_md.
ALTER TABLE `layanans` ADD COLUMN `description` text;
--> statement-breakpoint
ALTER TABLE `cuisines` ADD COLUMN `ingredients_md` text;
--> statement-breakpoint
UPDATE `cuisines`
SET `ingredients_md` = (
  SELECT group_concat('- ' || trim(value), char(10))
  FROM json_each(`cuisines`.`ingredients_json`)
  WHERE trim(value) != ''
)
WHERE `ingredients_md` IS NULL
  AND `ingredients_json` IS NOT NULL
  AND json_valid(`ingredients_json`) = 1
  AND json_type(`ingredients_json`) = 'array'
  AND json_array_length(`ingredients_json`) > 0;
