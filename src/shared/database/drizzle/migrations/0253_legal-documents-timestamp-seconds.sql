-- Seed legal lama simpan unix ms (unixepoch() * 1000); kolom Drizzle mode timestamp = detik.
-- Nilai > 10_000_000_000 = ms, konversi ke detik agar tampilan admin/mobile benar.
UPDATE `legal_documents`
SET `published_at` = `published_at` / 1000
WHERE `published_at` IS NOT NULL AND `published_at` > 10000000000;--> statement-breakpoint
UPDATE `legal_documents`
SET `created_at` = `created_at` / 1000
WHERE `created_at` > 10000000000;--> statement-breakpoint
UPDATE `legal_documents`
SET `updated_at` = `updated_at` / 1000
WHERE `updated_at` IS NOT NULL AND `updated_at` > 10000000000;