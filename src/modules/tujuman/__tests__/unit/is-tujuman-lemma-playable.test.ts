import { describe, expect, it } from 'vitest';
import {
  isTujumanLemmaPlayable,
  isTujumanSnapshotPlayable,
} from '../../domain/is-tujuman-lemma-playable';

describe('isTujumanLemmaPlayable', () => {
  it('menerima huruf Latin saja', () => {
    expect(isTujumanLemmaPlayable('BUKU')).toBe(true);
    expect(isTujumanLemmaPlayable('siange')).toBe(true);
  });

  it('menolak apostrophe, digit, spasi', () => {
    expect(isTujumanLemmaPlayable("siange'")).toBe(false);
    expect(isTujumanLemmaPlayable("ma'af")).toBe(false);
    expect(isTujumanLemmaPlayable('kata1')).toBe(false);
    expect(isTujumanLemmaPlayable('kata 1')).toBe(false);
    expect(isTujumanLemmaPlayable('semi-ada')).toBe(false);
  });
});

describe('isTujumanSnapshotPlayable', () => {
  it('tolak siange dengan letter_count ikut kutip', () => {
    expect(
      isTujumanSnapshotPlayable({ lemma: "siange'", letter_count: 7 }),
    ).toBe(false);
  });

  it('terima lemma bersih dengan letter_count cocok', () => {
    expect(isTujumanSnapshotPlayable({ lemma: 'SIANGE', letter_count: 6 })).toBe(
      true,
    );
  });
});
