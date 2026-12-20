import { describe, expect, it } from 'vitest';
import {
  collectSanitizedCluesFromCandidates,
  pickPrimaryAndMoreClues,
  pickSanitizedClue,
  sanitizeClueText,
} from '@/modules/tujuman/domain/clue';

describe('sanitizeClueText', () => {
  it('menghapus lemma hanya sebagai token utuh', () => {
    expect(sanitizeClueText('tempat menyimpan buku', 'BUKU')).toBe(
      'tempat menyimpan',
    );
    expect(sanitizeClueText('bukubuku lucu', 'BUKU')).toBe('bukubuku lucu');
  });

  it('case-insensitive untuk lemma', () => {
    expect(sanitizeClueText('waktu Siang panas', 'SIANG')).toBe('waktu panas');
  });

  it('null bila teks hanya lemma', () => {
    expect(sanitizeClueText('rumah', 'RUMAH')).toBeNull();
  });
});

describe('pickSanitizedClue', () => {
  it('prioritas terjemahan lalu definisi', () => {
    expect(
      pickSanitizedClue('KATA', 'padanan id', 'definisi panjang')?.clue_kind,
    ).toBe('translation');
    expect(
      pickSanitizedClue('KATA', null, 'definisi panjang')?.clue_kind,
    ).toBe('definition');
  });
});

describe('collectSanitizedCluesFromCandidates', () => {
  it('mengumpulkan terjemahan dan definisi unik', () => {
    const clues = collectSanitizedCluesFromCandidates('BUKU', [
      { translation: 'tempat buku tulis', definition: 'alat untuk baca' },
      { translation: 'jilid kertas', definition: null },
    ]);
    expect(clues.map((c) => c.clue)).toEqual([
      'tempat tulis',
      'alat untuk baca',
      'jilid kertas',
    ]);
  });

  it('dedupe teks sama case-insensitive', () => {
    const clues = collectSanitizedCluesFromCandidates('X', [
      { translation: 'Sama', definition: null },
      { translation: 'sama', definition: null },
    ]);
    expect(clues).toHaveLength(1);
  });
});

describe('pickPrimaryAndMoreClues', () => {
  it('memisahkan primary dan more dengan cap', () => {
    const candidates = [
      { translation: 'satu', definition: 'def satu' },
      { translation: 'dua', definition: 'def dua' },
      { translation: 'tiga', definition: null },
    ];
    const { primary, moreClues } = pickPrimaryAndMoreClues(
      'ZZZZ',
      candidates,
      () => true,
      2,
    );
    expect(primary?.clue).toBe('satu');
    expect(moreClues).toHaveLength(2);
    expect(moreClues[0]?.text).toBe('def satu');
  });
});