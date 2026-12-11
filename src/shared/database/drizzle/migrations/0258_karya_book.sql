-- Migration 0258: karyas kind=book + kolom book_type (PRD KARYA.md G1).
-- Enum kind di Drizzle; SQLite tetap text. Roles buku divalidasi di API (G2).

ALTER TABLE `karyas` ADD `book_type` text;
