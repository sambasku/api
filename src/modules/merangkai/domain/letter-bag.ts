const RARE = new Set(['Q', 'X', 'Z']);

/** Weighted pick; down-weights rare letters for filler stability. */
export function buildLetterWeights(poolWords: readonly string[]): Map<string, number> {
  const weights = new Map<string, number>();
  for (const word of poolWords) {
    for (const ch of word) {
      const w = RARE.has(ch) ? 0.15 : 1;
      weights.set(ch, (weights.get(ch) ?? 0) + w);
    }
  }
  if (weights.size === 0) {
    for (const ch of 'AEIOULMNTRSK') {
      weights.set(ch, 1);
    }
  }
  return weights;
}

export function pickRandomLetter(
  weights: Map<string, number>,
  rng: () => number,
): string {
  let total = 0;
  for (const w of weights.values()) total += w;
  let roll = rng() * total;
  for (const [ch, w] of weights) {
    roll -= w;
    if (roll <= 0) return ch;
  }
  return 'A';
}

export function fillEmptyCells(
  board: string[],
  weights: Map<string, number>,
  rng: () => number,
  skipIndices?: ReadonlySet<number>,
): void {
  for (let i = 0; i < board.length; i++) {
    if (skipIndices?.has(i)) continue;
    if (!board[i]) board[i] = pickRandomLetter(weights, rng);
  }
}