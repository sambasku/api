CREATE TABLE `language_word_counts` (
	`language_id` text PRIMARY KEY NOT NULL,
	`word_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`language_id`) REFERENCES `languages`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `language_word_counts` (`language_id`, `word_count`)
SELECT `language_id`, COUNT(*) FROM `words` WHERE `deleted_at` IS NULL GROUP BY `language_id`;
--> statement-breakpoint
CREATE TRIGGER `words_ai_language_word_counts`
AFTER INSERT ON `words`
WHEN NEW.`deleted_at` IS NULL
BEGIN
	INSERT INTO `language_word_counts` (`language_id`, `word_count`)
	VALUES (NEW.`language_id`, 1)
	ON CONFLICT (`language_id`) DO UPDATE SET `word_count` = `word_count` + 1;
END;
--> statement-breakpoint
CREATE TRIGGER `words_au_language_word_counts`
AFTER UPDATE OF `language_id`, `deleted_at` ON `words`
BEGIN
	UPDATE `language_word_counts`
	SET `word_count` = `word_count` - 1
	WHERE OLD.`deleted_at` IS NULL
	  AND (NEW.`deleted_at` IS NOT NULL OR NEW.`language_id` IS NOT OLD.`language_id`)
	  AND `language_id` = OLD.`language_id`
	  AND `word_count` > 0;
	INSERT INTO `language_word_counts` (`language_id`, `word_count`)
	SELECT NEW.`language_id`, 1
	WHERE NEW.`deleted_at` IS NULL
	  AND (OLD.`deleted_at` IS NOT NULL OR NEW.`language_id` IS NOT OLD.`language_id`)
	ON CONFLICT (`language_id`) DO UPDATE SET `word_count` = `word_count` + 1;
END;
--> statement-breakpoint
CREATE TRIGGER `words_ad_language_word_counts`
AFTER DELETE ON `words`
WHEN OLD.`deleted_at` IS NULL
BEGIN
	UPDATE `language_word_counts`
	SET `word_count` = `word_count` - 1
	WHERE `language_id` = OLD.`language_id`
	  AND `word_count` > 0;
END;
--> statement-breakpoint
CREATE INDEX `contribution_reviews_reviewer_idx`
ON `contribution_reviews` (`reviewer_id`);
