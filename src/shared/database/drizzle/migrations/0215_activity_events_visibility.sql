-- Migration 0215: privasi per-item event aktivitas (mobile#402).
-- 'public' = tampil di feed beranda & profil publik; 'owner_only' = hanya pemilik akun.
ALTER TABLE `activity_events` ADD COLUMN `visibility` text NOT NULL DEFAULT 'public';
