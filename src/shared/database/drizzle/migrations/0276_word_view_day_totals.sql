CREATE TABLE `word_view_day_totals` (
	`word_id` text NOT NULL,
	`day` text NOT NULL,
	`viewers` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`word_id`, `day`),
	FOREIGN KEY (`word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `word_view_day_totals_day_idx` ON `word_view_day_totals` (`day`);
--> statement-breakpoint
CREATE TRIGGER `word_views_ai_day_totals`
AFTER INSERT ON `word_views`
BEGIN
	INSERT INTO `word_view_day_totals` (`word_id`, `day`, `viewers`)
	VALUES (NEW.`word_id`, NEW.`day`, 1)
	ON CONFLICT (`word_id`, `day`) DO UPDATE SET `viewers` = `viewers` + 1;
END;
--> statement-breakpoint
INSERT INTO `word_view_day_totals` (`word_id`, `day`, `viewers`)
SELECT `word_id`, `day`, COUNT(*) FROM `word_views` GROUP BY `word_id`, `day`;
