import { mulberry32 } from './random';

/** Hash string to uint32 for deterministic mulberry32. */
export function hashSeedString(input: string): number {
  let h = 1779033703 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export function merangkaiDailyRng(dailyDate: string, secret: string): () => number {
  return mulberry32(hashSeedString(`${dailyDate}:${secret}`));
}