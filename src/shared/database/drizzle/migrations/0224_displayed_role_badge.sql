-- Migration 0224: preferensi lencana peran publik (sponsor | verifier | mitra).
ALTER TABLE `users` ADD COLUMN `displayed_role_badge` text;
