-- Repair: pastikan UNIQUE (user_id, type, target_kind, target_id) ada di Turso.
-- Tanpa index 4-kolom ini, upsertUnread (ON CONFLICT DO UPDATE) gagal total
-- (SQLITE_UNKNOWN: ON CONFLICT clause does not match any PRIMARY KEY or
-- UNIQUE constraint) → inbox jinye_comment / vote refresh tidak tertulis.
--
-- 0000 buat index 3-kolom `notifications_user_target_unique`;
-- 0031 ganti ke 4-kolom `notifications_user_type_target_unique`.
-- Kalau 0031 skip/partial, ON CONFLICT 4 kolom tidak match index 3 kolom.
-- Dedupe dulu: create() tanpa unique index bisa tulis baris kembar (id ULID baru).

DELETE FROM `notifications`
WHERE EXISTS (
  SELECT 1 FROM `notifications` AS `newer`
  WHERE `newer`.`user_id` = `notifications`.`user_id`
    AND `newer`.`type` = `notifications`.`type`
    AND `newer`.`target_kind` = `notifications`.`target_kind`
    AND `newer`.`target_id` = `notifications`.`target_id`
    AND `newer`.`id` > `notifications`.`id`
);--> statement-breakpoint
DROP INDEX IF EXISTS `notifications_user_target_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `notifications_user_type_target_unique`
  ON `notifications` (`user_id`, `type`, `target_kind`, `target_id`);
