-- Phase 1 Bejelujur: nama terstruktur + tanggal GEDCOM-compliant.
ALTER TABLE `bj_persons` ADD COLUMN `given` text;--> statement-breakpoint
ALTER TABLE `bj_persons` ADD COLUMN `surname` text;--> statement-breakpoint
ALTER TABLE `bj_persons` ADD COLUMN `prefix` text;--> statement-breakpoint
ALTER TABLE `bj_persons` ADD COLUMN `suffix` text;--> statement-breakpoint
ALTER TABLE `bj_persons` ADD COLUMN `nickname` text;--> statement-breakpoint
ALTER TABLE `bj_events` ADD COLUMN `date_kind` text;--> statement-breakpoint
ALTER TABLE `bj_events` ADD COLUMN `date_from` text;--> statement-breakpoint
ALTER TABLE `bj_events` ADD COLUMN `date_to` text;
