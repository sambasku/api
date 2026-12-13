-- Migration 0262: buang vote pada target komentar (#457 comment react).
-- Tidak di-migrate ke emoji; reaction mulai kosong.
DELETE FROM `votes` WHERE `entity_type` IN (
  'comment',
  'article_comment',
  'jinye_comment',
  'place_comment',
  'usaha_comment',
  'cuisine_comment',
  'event_comment',
  'karya_comment'
);
