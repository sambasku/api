import { describe, expect, it } from 'vitest';
import {
  buildJinyeAskCensorTerms,
  censorJinyeAskLemma,
  jinyeAskLemmaForAnswer,
  normalizeJinyeAskLemmaInput,
} from '../../application/utils/jinye-ask-lemma-guard';

describe('jinye-ask-lemma-guard', () => {
  it('normalizeJinyeAskLemmaInput trim dan spasi tunggal', () => {
    expect(normalizeJinyeAskLemmaInput('  a   b  ')).toBe('a b');
  });

  it('filterJinyeAskLemmaBlocklist menyensor kata blocklist', () => {
    const terms = buildJinyeAskCensorTerms(['bodoh'], 'Ini bodoh', null);
    const out = censorJinyeAskLemma('Ini bodoh', terms);
    expect(out.filtered).toBe('Ini ***');
    expect(out.bodyOriginal).toBe('Ini bodoh');
  });

  it('label seksual menambah lemma ke terms', () => {
    const terms = buildJinyeAskCensorTerms([], 'batang', {
      id: 'w1',
      status: 'published',
      usageLabels: ['seksual'],
    });
    const out = censorJinyeAskLemma('batang', terms);
    expect(out.filtered).toBe('***');
    expect(out.bodyOriginal).toBe('batang');
  });

  it('jinyeAskLemmaForAnswer pakai body_original bila ada', () => {
    expect(
      jinyeAskLemmaForAnswer({ askLemma: '***', bodyOriginal: 'batang' }),
    ).toBe('batang');
    expect(jinyeAskLemmaForAnswer({ askLemma: 'rumah', bodyOriginal: null })).toBe(
      'rumah',
    );
  });
});