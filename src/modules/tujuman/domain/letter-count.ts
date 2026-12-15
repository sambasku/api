/** Panjang huruf lemma tanpa spasi, koma, atau hubung. */
export function tujumanLetterCount(lemma: string): number {
  return lemma.replace(/[\s,\-]/g, '').length;
}