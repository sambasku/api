import type { PetakatePoolCandidate } from '../domain/repositories/petakate.repository';

const encoder = new TextEncoder();

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
}

/** Pilih deterministik dari pool (seed = tanggal atau nonce latihan). */
export async function pickPoolCandidate(
  candidates: readonly PetakatePoolCandidate[],
  seed: string,
): Promise<PetakatePoolCandidate> {
  if (candidates.length === 0) {
    throw new Error('petakate pool empty');
  }
  let best = candidates[0]!;
  let bestHash = await sha256Hex(`${best.wordId}:${seed}`);
  for (let i = 1; i < candidates.length; i++) {
    const cand = candidates[i]!;
    const h = await sha256Hex(`${cand.wordId}:${seed}`);
    if (h < bestHash) {
      bestHash = h;
      best = cand;
    }
  }
  return best;
}