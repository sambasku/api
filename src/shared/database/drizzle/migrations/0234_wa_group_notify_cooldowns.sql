CREATE TABLE `wa_group_notify_cooldowns` (
	`dedupe_key` text PRIMARY KEY NOT NULL,
	`last_sent_at` integer NOT NULL
);
