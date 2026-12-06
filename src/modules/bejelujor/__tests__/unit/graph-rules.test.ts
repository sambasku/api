import { describe, expect, it } from 'vitest';
import { findViolation, type GraphState } from '../../domain/graph-rules';

function state(
  families: Array<[string, string | null, string | null]>,
  links: Array<[string, string]>,
): GraphState {
  return {
    families: new Map(
      families.map(([id, partner1Id, partner2Id]) => [id, { id, partner1Id, partner2Id }]),
    ),
    childLinks: links.map(([familyId, personId]) => ({ familyId, personId })),
  };
}

describe('findViolation', () => {
  it('menolak self-link: orang tua sama dengan anak', () => {
    const s = state([['F1', 'A', null]], [['F1', 'A']]);
    expect(findViolation(s, { kind: 'family_child', familyId: 'F1', personId: 'A' })).toBe(
      'SELF_LINK',
    );
  });

  it('menolak siklus: orang tua adalah keturunan anak', () => {
    // B anak dari F1 (orang tua A). Sekarang A dijadikan anak dari F2 (orang tua B):
    // B sudah keturunan A, jadi B tidak boleh jadi orang tua A.
    const s = state(
      [
        ['F1', 'A', 'X'],
        ['F2', 'B', 'Y'],
      ],
      [
        ['F1', 'B'], // B anak A
        ['F2', 'A'], // A anak B (candidate)
      ],
    );
    expect(findViolation(s, { kind: 'family_child', familyId: 'F2', personId: 'A' })).toBe(
      'PARENT_CYCLE',
    );
  });

  it('menolak pasangan yang sudah menjadi orang tua pasangannya', () => {
    // A anak dari F0 (orang tua P dan C). Lalu F1 dibuat dengan pasangan A dan P.
    const s = state(
      [
        ['F0', 'P', 'C'],
        ['F1', 'A', 'P'],
      ],
      [['F0', 'A']],
    );
    expect(findViolation(s, { kind: 'family', familyId: 'F1' })).toBe('PARENT_CHILD_MARRIAGE');
  });

  it('menolak anak di dua perkawinan berbeda untuk satu orang tua', () => {
    // K anak dari P dan X (F1). Sekarang K dilink ke F2 bersama P dan Y.
    const s = state(
      [
        ['F1', 'P', 'X'],
        ['F2', 'P', 'Y'],
      ],
      [
        ['F1', 'K'],
        ['F2', 'K'],
      ],
    );
    expect(findViolation(s, { kind: 'family_child', familyId: 'F2', personId: 'K' })).toBe(
      'CHILD_OTHER_MARRIAGE',
    );
  });

  it('mengizinkan anak yang sama dari pasangan yang sama lewat dua family id', () => {
    const s = state(
      [
        ['F1', 'P', 'X'],
        ['F2', 'P', 'X'],
      ],
      [
        ['F1', 'K'],
        ['F2', 'K'],
      ],
    );
    expect(findViolation(s, { kind: 'family_child', familyId: 'F2', personId: 'K' })).toBeNull();
  });

  it('mengizinkan saudara kandung masuk satu family', () => {
    const s = state([['F1', 'P', 'X']], [
      ['F1', 'K'],
      ['F1', 'L'],
    ]);
    expect(findViolation(s, { kind: 'family_child', familyId: 'F1', personId: 'L' })).toBeNull();
  });

  it('mengizinkan sepupu menikah (bukan siklus)', () => {
    // M anak dari P+X, N anak dari Q+Z. M dan N menikah di F3.
    const s = state(
      [
        ['F1', 'P', 'X'],
        ['F2', 'Q', 'Z'],
        ['F3', 'M', 'N'],
      ],
      [
        ['F1', 'M'],
        ['F2', 'N'],
      ],
    );
    expect(findViolation(s, { kind: 'family', familyId: 'F3' })).toBeNull();
  });
});
