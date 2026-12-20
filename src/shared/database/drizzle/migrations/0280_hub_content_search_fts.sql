-- FTS5 trigram untuk hub search content (api#142 #4).
-- Ganti LIKE '%q%' full-scan di jinye / chat / pantun / discussion.
-- Pola sama pantuns_search_fts (0104) + words_search_fts (0069).
CREATE VIRTUAL TABLE IF NOT EXISTS `hub_content_search_fts` USING fts5(
  `text`,
  `source_kind` UNINDEXED,
  `owner_id` UNINDEXED,
  tokenize = 'trigram'
);
--> statement-breakpoint
-- jinye
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_jinye_ai`
AFTER INSERT ON `jinye`
WHEN new.status = 'published' AND length(trim(new.body)) > 0
BEGIN
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  VALUES (new.body, 'jinye', new.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_jinye_au`
AFTER UPDATE ON `jinye`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = new.id AND source_kind = 'jinye';
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  SELECT new.body, 'jinye', new.id
  WHERE new.status = 'published' AND length(trim(new.body)) > 0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_jinye_ad`
AFTER DELETE ON `jinye`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = old.id AND source_kind = 'jinye';
END;
--> statement-breakpoint
-- chat_messages (teks publik saja)
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_chat_ai`
AFTER INSERT ON `chat_messages`
WHEN new.deleted_at IS NULL
  AND new.kind = 'text'
  AND new.body IS NOT NULL
  AND length(trim(new.body)) > 0
BEGIN
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  VALUES (new.body, 'chat', new.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_chat_au`
AFTER UPDATE ON `chat_messages`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = new.id AND source_kind = 'chat';
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  SELECT new.body, 'chat', new.id
  WHERE new.deleted_at IS NULL
    AND new.kind = 'text'
    AND new.body IS NOT NULL
    AND length(trim(new.body)) > 0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_chat_ad`
AFTER DELETE ON `chat_messages`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = old.id AND source_kind = 'chat';
END;
--> statement-breakpoint
-- pantuns: CAST(lines) = bentuk yang sama dengan LIKE hub lama
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_pantun_ai`
AFTER INSERT ON `pantuns`
WHEN new.status = 'published'
BEGIN
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  VALUES (CAST(new.lines AS TEXT), 'pantun', new.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_pantun_au`
AFTER UPDATE ON `pantuns`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = new.id AND source_kind = 'pantun';
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  SELECT CAST(new.lines AS TEXT), 'pantun', new.id
  WHERE new.status = 'published';
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_pantun_ad`
AFTER DELETE ON `pantuns`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = old.id AND source_kind = 'pantun';
END;
--> statement-breakpoint
-- discussions
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_discussion_ai`
AFTER INSERT ON `discussions`
WHEN new.status = 'published'
  AND new.body IS NOT NULL
  AND length(trim(new.body)) > 0
BEGIN
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  VALUES (new.body, 'discussion', new.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_discussion_au`
AFTER UPDATE ON `discussions`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = new.id AND source_kind = 'discussion';
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  SELECT new.body, 'discussion', new.id
  WHERE new.status = 'published'
    AND new.body IS NOT NULL
    AND length(trim(new.body)) > 0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_discussion_ad`
AFTER DELETE ON `discussions`
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = old.id AND source_kind = 'discussion';
END;
--> statement-breakpoint
-- Backfill published / text aktif
INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
SELECT body, 'jinye', id FROM jinye
WHERE status = 'published' AND length(trim(body)) > 0;
--> statement-breakpoint
INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
SELECT body, 'chat', id FROM chat_messages
WHERE deleted_at IS NULL
  AND kind = 'text'
  AND body IS NOT NULL
  AND length(trim(body)) > 0;
--> statement-breakpoint
INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
SELECT CAST(lines AS TEXT), 'pantun', id FROM pantuns
WHERE status = 'published';
--> statement-breakpoint
INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
SELECT body, 'discussion', id FROM discussions
WHERE status = 'published'
  AND body IS NOT NULL
  AND length(trim(body)) > 0;
