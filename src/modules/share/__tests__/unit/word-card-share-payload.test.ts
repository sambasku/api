import { describe, expect, it } from 'vitest';
import {
  buildWordCardSharePayload,
  parseWordCardSharePayload,
  wordCardShareFeedText,
} from '../../domain/word-card-share-payload';

describe('word-card-share-payload', () => {
  it('build dan parse round-trip', () => {
    const raw = buildWordCardSharePayload({
      imageUrl: 'https://cdn.example/card.png',
      caption: 'Halo',
    });
    expect(parseWordCardSharePayload(raw)).toEqual({
      imageUrl: 'https://cdn.example/card.png',
      caption: 'Halo',
    });
  });

  it('feed text dengan lemma dan caption', () => {
    const p = parseWordCardSharePayload(
      buildWordCardSharePayload({
        imageUrl: 'https://cdn.example/c.png',
        caption: 'Cat',
      }),
    )!;
    expect(wordCardShareFeedText(p, 'lading')).toBe(
      'Membagikan kartu · "lading"\nCat',
    );
  });

  it('non-JSON frozen tidak diparse', () => {
    expect(parseWordCardSharePayload('Membagikan kartu')).toBeNull();
  });
});