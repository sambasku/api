import { normalizeTujumanLemma } from '@/modules/tujuman/domain/normalize-guess';

export type MerangkaiPoolWord = {
  wordId: string;
  lemma: string;
  normalized: string;
  length: number;
};

export function toMerangkaiPoolWord(wordId: string, lemma: string): MerangkaiPoolWord | null {
  const normalized = normalizeTujumanLemma(lemma);
  if (!/^[A-Z]+$/.test(normalized)) return null;
  const length = normalized.length;
  if (length < 3 || length > 8) return null;
  return { wordId, lemma, normalized, length };
}