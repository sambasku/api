/** Panjang huruf lemma tanpa spasi, koma, atau hubung. */
export function petakateLetterCount(lemma: string): number {
  return lemma.replace(/[\s,\-]/g, '').length;
}