import { describe, expect, it } from 'vitest';
import {
  categoryIdsMissingFrom,
  variantFormsToInsert,
} from '../../application/utils/apply-changes-write-batch';

describe('categoryIdsMissingFrom', () => {
  it('skip yang sudah aktif + dedupe request', () => {
    expect(
      categoryIdsMissingFrom(['a', 'b', 'a', 'c'], ['b', 'd']),
    ).toEqual(['a', 'c']);
  });

  it('kosong bila semua sudah ada', () => {
    expect(categoryIdsMissingFrom(['a'], ['a'])).toEqual([]);
  });
});

describe('variantFormsToInsert', () => {
  it('skip form = lemma (case-insensitive) + dedupe', () => {
    expect(
      variantFormsToInsert(
        [
          { form: 'Kata', variantType: 'alternative' },
          { form: '  lain  ' },
          { form: 'LAIN', dialectId: 'd1' },
          { form: 'ketiga', variantType: 'spelling' },
        ],
        'kata',
      ),
    ).toEqual([
      { form: 'lain', variantType: 'alternative', dialectId: null },
      { form: 'ketiga', variantType: 'spelling', dialectId: null },
    ]);
  });
});
