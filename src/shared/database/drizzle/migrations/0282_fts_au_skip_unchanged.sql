-- #143 #10: FTS AFTER UPDATE jangan rewrite index bila kolom terindeks
-- tidak berubah (updated_at / counter / soft meta saja). Single-writer:
-- setiap UPDATE words/jinye/chat/pantun/dll sebelumnya = DELETE+INSERT FTS.
--
-- Pola: DROP + CREATE dengan WHEN (old.col IS NOT new.col ...) pada
-- field yang masuk index. Body tetap DELETE + INSERT kondisional.

-- words lemma (0069)
DROP TRIGGER IF EXISTS `words_search_fts_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `words_search_fts_au`
AFTER UPDATE ON `words`
WHEN new.status = 'published'
  AND (old.lemma IS NOT new.lemma OR old.status IS NOT new.status)
BEGIN
  DELETE FROM words_search_fts WHERE word_id = new.id AND kind = 'lemma';
  INSERT INTO words_search_fts (text, word_id, kind)
  VALUES (new.lemma, new.id, 'lemma');
END;
--> statement-breakpoint
-- Unpublish: buang lemma dari index (0069 lama diam saat status keluar published).
CREATE TRIGGER IF NOT EXISTS `words_search_fts_au_unpublish`
AFTER UPDATE ON `words`
WHEN old.status = 'published' AND new.status IS NOT 'published'
BEGIN
  DELETE FROM words_search_fts WHERE word_id = new.id AND kind = 'lemma';
END;
--> statement-breakpoint

-- pantuns + replies (0104)
DROP TRIGGER IF EXISTS `pantuns_search_fts_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `pantuns_search_fts_au`
AFTER UPDATE ON `pantuns`
WHEN old.lines IS NOT new.lines OR old.status IS NOT new.status
BEGIN
  DELETE FROM pantuns_search_fts WHERE owner_id = new.id AND owner_table = 'pantun';
  INSERT INTO pantuns_search_fts (text, owner_table, owner_id)
  SELECT je.value, 'pantun', new.id FROM json_each(new.lines) je
  WHERE new.status = 'published';
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `pantun_replies_search_fts_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `pantun_replies_search_fts_au`
AFTER UPDATE ON `pantun_replies`
WHEN old.lines IS NOT new.lines OR old.status IS NOT new.status
BEGIN
  DELETE FROM pantuns_search_fts WHERE owner_id = new.id AND owner_table = 'reply';
  INSERT INTO pantuns_search_fts (text, owner_table, owner_id)
  SELECT je.value, 'reply', new.id FROM json_each(new.lines) je
  WHERE new.status = 'published';
END;
--> statement-breakpoint

-- hub content (0280)
DROP TRIGGER IF EXISTS `hub_content_fts_jinye_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_jinye_au`
AFTER UPDATE ON `jinye`
WHEN old.body IS NOT new.body OR old.status IS NOT new.status
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = new.id AND source_kind = 'jinye';
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  SELECT new.body, 'jinye', new.id
  WHERE new.status = 'published' AND length(trim(new.body)) > 0;
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `hub_content_fts_chat_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_chat_au`
AFTER UPDATE ON `chat_messages`
WHEN old.body IS NOT new.body
  OR old.deleted_at IS NOT new.deleted_at
  OR old.kind IS NOT new.kind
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
DROP TRIGGER IF EXISTS `hub_content_fts_pantun_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_pantun_au`
AFTER UPDATE ON `pantuns`
WHEN old.lines IS NOT new.lines OR old.status IS NOT new.status
BEGIN
  DELETE FROM hub_content_search_fts
  WHERE owner_id = new.id AND source_kind = 'pantun';
  INSERT INTO hub_content_search_fts (text, source_kind, owner_id)
  SELECT CAST(new.lines AS TEXT), 'pantun', new.id
  WHERE new.status = 'published';
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `hub_content_fts_discussion_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `hub_content_fts_discussion_au`
AFTER UPDATE ON `discussions`
WHEN old.body IS NOT new.body OR old.status IS NOT new.status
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

-- articles (0112)
DROP TRIGGER IF EXISTS `articles_search_fts_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `articles_search_fts_au`
AFTER UPDATE ON `articles`
WHEN old.title IS NOT new.title
  OR old.excerpt IS NOT new.excerpt
  OR old.body_text IS NOT new.body_text
  OR old.status IS NOT new.status
BEGIN
  DELETE FROM articles_search_fts WHERE owner_id = new.id;
  INSERT INTO articles_search_fts (text, owner_id)
  SELECT new.title || ' ' || new.excerpt || ' ' || new.body_text, new.id
  WHERE new.status = 'published';
END;
--> statement-breakpoint

-- layanan (0140)
DROP TRIGGER IF EXISTS `layanans_search_fts_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `layanans_search_fts_au`
AFTER UPDATE ON `layanans`
WHEN old.name IS NOT new.name
  OR old.address_text IS NOT new.address_text
  OR old.region_id IS NOT new.region_id
  OR old.publish_status IS NOT new.publish_status
BEGIN
  DELETE FROM layanans_search_fts WHERE owner_id = new.id;
  INSERT INTO layanans_search_fts (text, owner_id)
  SELECT x.text, new.id FROM (
    SELECT new.name AS text
    UNION ALL SELECT COALESCE(new.address_text, '')
    UNION ALL SELECT r.name FROM regions r WHERE r.id = new.region_id
  ) x WHERE new.publish_status = 'published' AND x.text <> '';
END;
--> statement-breakpoint

-- tutur adat (0248)
DROP TRIGGER IF EXISTS `tutur_adat_entries_search_fts_au`;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `tutur_adat_entries_search_fts_au`
AFTER UPDATE ON `tutur_adat_entries`
WHEN old.title IS NOT new.title
  OR old.body_text IS NOT new.body_text
  OR old.status IS NOT new.status
BEGIN
  DELETE FROM tutur_adat_entries_search_fts WHERE owner_id = new.id;
  INSERT INTO tutur_adat_entries_search_fts (text, owner_id)
  SELECT new.title || ' ' || new.body_text, new.id
  WHERE new.status = 'published';
END;
