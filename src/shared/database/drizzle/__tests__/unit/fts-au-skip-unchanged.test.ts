import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard #143 #10: migration 0282 wajib pasang WHEN skip pada FTS AU
 * supaya UPDATE meta (updated_at / counter) tidak DELETE+INSERT index.
 */
describe('0282_fts_au_skip_unchanged', () => {
  const sql = readFileSync(
    resolve(
      __dirname,
      '../../migrations/0282_fts_au_skip_unchanged.sql',
    ),
    'utf8',
  );

  it('mengganti AU triggers utama + WHEN pada kolom index', () => {
    const mustDrop = [
      'words_search_fts_au',
      'pantuns_search_fts_au',
      'hub_content_fts_jinye_au',
      'hub_content_fts_chat_au',
      'articles_search_fts_au',
    ];
    for (const name of mustDrop) {
      expect(sql).toContain(`DROP TRIGGER IF EXISTS \`${name}\``);
      expect(sql).toContain(`CREATE TRIGGER IF NOT EXISTS \`${name}\``);
    }
    expect(sql).toContain('old.lemma IS NOT new.lemma');
    expect(sql).toContain('old.body IS NOT new.body');
    expect(sql).toContain('old.lines IS NOT new.lines');
    expect(sql).toContain('words_search_fts_au_unpublish');
  });
});
