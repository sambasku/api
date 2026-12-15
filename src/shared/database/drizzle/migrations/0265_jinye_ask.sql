-- Migration 0265: Jinye tanya arti. Kolom lemma + tautan jawaban ke makna.
ALTER TABLE `jinye` ADD `ask_lemma` text;
--> statement-breakpoint
ALTER TABLE `jinye` ADD `ask_word_id` text REFERENCES `words`(`id`);
--> statement-breakpoint
CREATE TABLE `jinye_ask_answers` (
	`id` text PRIMARY KEY NOT NULL,
	`jinye_id` text NOT NULL,
	`comment_id` text NOT NULL,
	`user_id` text NOT NULL,
	`word_id` text NOT NULL,
	`meaning_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`jinye_id`) REFERENCES `jinye`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`comment_id`) REFERENCES `jinye_comments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`meaning_id`) REFERENCES `meanings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jinye_ask_answers_comment_id_unique` ON `jinye_ask_answers` (`comment_id`);
--> statement-breakpoint
CREATE INDEX `jinye_ask_answers_jinye_user_idx` ON `jinye_ask_answers` (`jinye_id`,`user_id`);
