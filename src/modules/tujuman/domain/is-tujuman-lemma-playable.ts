import { normalizeTujumanLemma } from './normalize-guess';

/** Letter pad A-Z: lemma jawaban hanya huruf Latin tanpa tanda. */
export function isTujumanLemmaPlayable(lemma: string): boolean {
  return /^[A-Za-z]+$/.test(lemma.trim());
}

/** Snapshot aman untuk grid: lemma huruf murni dan letter_count cocok normalisasi. */
export function isTujumanSnapshotPlayable(snapshot: {
  lemma: string;
  letter_count: number;
}): boolean {
  if (!isTujumanLemmaPlayable(snapshot.lemma)) return false;
  const normalized = normalizeTujumanLemma(snapshot.lemma);
  return (
    normalized.length === snapshot.letter_count &&
    normalized.length >= 4 &&
    normalized.length <= 8
  );
}
