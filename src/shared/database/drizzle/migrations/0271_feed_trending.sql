CREATE TABLE `feed_trending` (
	`generation` integer NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`reason` text NOT NULL,
	`score` real NOT NULL,
	`computed_at` integer NOT NULL,
	PRIMARY KEY(`generation`, `entity_type`, `entity_id`)
);
--> statement-breakpoint
CREATE INDEX `feed_trending_gen_score_idx` ON `feed_trending` (`generation`,`score`);
