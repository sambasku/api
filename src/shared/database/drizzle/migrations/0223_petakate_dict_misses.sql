-- Migration 0223: log tebakan Petakate di luar kamus (+ denorm antrian usulan).
CREATE TABLE `petakate_dict_misses` (
  `id` text PRIMARY KEY NOT NULL,
  `normalized_lemma` text NOT NULL,
  `hit_count` integer NOT NULL DEFAULT 1,
  `has_pending_contribution` integer NOT NULL DEFAULT 0,
  `pending_contribution_id` text,
  `sample_puzzle_id` text,
  `first_seen_at` integer NOT NULL,
  `last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `petakate_dict_misses_lemma_uidx` ON `petakate_dict_misses` (`normalized_lemma`);
--> statement-breakpoint
CREATE INDEX `petakate_dict_misses_pending_idx` ON `petakate_dict_misses` (`has_pending_contribution`);
