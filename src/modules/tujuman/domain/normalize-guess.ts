/** Trim, uppercase, strip aksen latin dan kutip typografis. */
export function normalizeTujumanGuess(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\u02BC\u2019'`]/g, '')
    .toUpperCase();
}

/** Bentuk bandingkan tebakan dengan lemma (tanpa spasi/koma/hubung). */
export function normalizeTujumanLemma(lemma: string): string {
  return normalizeTujumanGuess(lemma.replace(/[\s,\-]+/g, ''));
}