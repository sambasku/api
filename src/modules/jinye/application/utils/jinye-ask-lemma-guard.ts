import { applyBlocklistFilter } from '@/modules/comment-blocklist/application/utils/apply-blocklist-filter';

export interface JinyeAskLemmaWordMeta {
  id: string;
  status: string;
  usageLabels: readonly string[];
}

export interface JinyeAskLemmaLookup {
  findActiveLemmaForCensor(normalizedLemma: string): Promise<JinyeAskLemmaWordMeta | null>;
}

/** Normalisasi satu lemma tanya (trim, spasi tunggal). */
export function normalizeJinyeAskLemmaInput(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Lemma kanonik untuk jawab arti (wire tampil tersensor; DB simpan asli di body_original). */
export function jinyeAskLemmaForAnswer(jinye: {
  askLemma?: string | null;
  bodyOriginal?: string | null;
}): string {
  const ask = jinye.askLemma?.trim() ?? '';
  if (!ask) return '';
  const orig = jinye.bodyOriginal?.trim();
  if (orig) return orig;
  return ask;
}

export function buildJinyeAskCensorTerms(
  blocklistWords: string[],
  normalizedLemma: string,
  wordMeta?: JinyeAskLemmaWordMeta | null,
): string[] {
  const terms = [...blocklistWords];
  const lemma = normalizedLemma.trim();
  if (!lemma) return terms;

  if (wordMeta?.usageLabels.includes('seksual')) {
    terms.push(lemma);
  }

  return terms;
}

export function censorJinyeAskLemma(
  lemma: string,
  terms: string[],
): { filtered: string; bodyOriginal: string | null } {
  const filtered = applyBlocklistFilter(lemma, terms);
  return {
    filtered,
    bodyOriginal: filtered !== lemma ? lemma : null,
  };
}