import { describe, it, expect } from 'vitest';
import {
  extractChildContext,
  extractSuggestionDetailChanges,
  formatWordAuditValue,
  wordClassContextFromSuggestion,
} from '../../infrastructure/word-change-history-formatter';

describe('word-change-history-formatter (#408)', () => {
  it('memformat status, word_type, is_verified, dan usageLabels ke teks lokal', () => {
    expect(formatWordAuditValue('status', 'published')).toBe('Tayang');
    expect(formatWordAuditValue('word_type', 'peribahasa')).toBe('Peribahasa');
    expect(formatWordAuditValue('is_verified', true)).toBe('Terverifikasi');
    expect(formatWordAuditValue('is_verified', false)).toBe('Belum diverifikasi');
    expect(formatWordAuditValue('usageLabels', ['kasar', 'kiasan'])).toBe('Kasar, Kiasan');
  });

  it('memformat object audit relations, variants, dan groups dengan isi aktual', () => {
    expect(
      formatWordAuditValue('variants', {
        added: [{ form: 'makatn' }],
        removed: [{ form: 'makan' }],
      }),
    ).toBe('Ditambah: makatn | Dihapus: makan');

    expect(
      formatWordAuditValue('groups', {
        joined: [{ name: 'Aktivitas harian' }],
        left: [],
        created: [],
      }),
    ).toBe('Gabung: Aktivitas harian');
  });

  it('mengekstrak diff makna, contoh, pelafalan, dan label penggunaan dengan konteks', () => {
    const baseline = {
      meanings: [
        {
          id: 'm1',
          definition: 'memasukkan makanan ke mulut',
          wordClassId: 'wc_n',
          translations: [{ translationText: 'makan' }],
        },
      ],
      examples: [{ id: 'e1', sourceSentence: 'Aku makan nasi' }],
      pronunciations: [{ id: 'p1', value: 'ma.kan' }],
    };
    const proposed = {
      meanings: [
        {
          meaningId: 'm1',
          action: 'update' as const,
          wordClassId: 'wc_v',
          definition: 'mengunyah dan menelan makanan',
        },
      ],
      examples: [{ exampleId: 'e1', action: 'update' as const, sourceSentence: 'Aku makatn nasi' }],
      pronunciations: [{ pronunciationId: 'p1', action: 'update' as const, value: 'ma.katn' }],
      usageLabelsToAdd: ['halus'],
    };

    expect(wordClassContextFromSuggestion(proposed, baseline)).toBe(
      'Arti: memasukkan makanan ke mulut',
    );

    const changes = extractSuggestionDetailChanges(proposed, baseline, new Set());
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entity: 'meaning',
          field: 'definition',
          changeKind: 'updated',
          displayOld: 'memasukkan makanan ke mulut',
          displayNew: 'mengunyah dan menelan makanan',
        }),
        expect.objectContaining({
          entity: 'example',
          field: 'source_sentence',
          changeKind: 'updated',
          displayOld: 'Aku makan nasi',
          displayNew: 'Aku makatn nasi',
        }),
        expect.objectContaining({
          entity: 'pronunciation',
          field: 'pronunciation',
          changeKind: 'updated',
          displayOld: 'ma.kan',
          displayNew: 'ma.katn',
        }),
        expect.objectContaining({
          entity: 'word',
          field: 'usage_labels',
          changeKind: 'added',
          displayOld: '-',
          displayNew: 'Halus',
        }),
      ]),
    );
  });

  it('mengekstrak child context untuk audit meaning/example', () => {
    expect(
      extractChildContext('meaning', { definition: 'makan' }, { is_verified: true }),
    ).toBe('Arti: makan');
  });
});
