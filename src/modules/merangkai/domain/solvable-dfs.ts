import {
  MERANGKAI_MAX_WORD_LEN,
  MERANGKAI_MIN_WORD_LEN,
} from './merangkai-constants';
import {
  cellIndex,
  cellKey,
  hexNeighbors,
  type HexCell,
} from './hex-grid';

const prefixCache = new WeakMap<ReadonlySet<string>, Set<string>>();

function prefixesOf(poolSet: ReadonlySet<string>): Set<string> {
  let prefixes = prefixCache.get(poolSet);
  if (!prefixes) {
    prefixes = new Set<string>();
    for (const word of poolSet) {
      const max = Math.min(word.length, MERANGKAI_MAX_WORD_LEN);
      for (let len = 1; len <= max; len++) prefixes.add(word.slice(0, len));
    }
    prefixCache.set(poolSet, prefixes);
  }
  return prefixes;
}

/**
 * Returns true if board has at least one path spelling a word in poolSet
 * that is not already in foundSet.
 *
 * Cabang dipangkas begitu rantai bukan awalan kata mana pun. Tanpa ini satu
 * papan bisa menelusuri jutaan rantai dan menembus batas CPU Workers.
 */
export function hasSolvableWord(
  board: readonly string[],
  poolSet: ReadonlySet<string>,
  foundSet: ReadonlySet<string>,
): boolean {
  const prefixes = prefixesOf(poolSet);
  const dfs = (cell: HexCell, path: string, used: Set<string>): boolean => {
    if (!prefixes.has(path)) return false;
    if (
      path.length >= MERANGKAI_MIN_WORD_LEN &&
      poolSet.has(path) &&
      !foundSet.has(path)
    ) {
      return true;
    }
    if (path.length >= MERANGKAI_MAX_WORD_LEN) return false;
    for (const n of hexNeighbors(cell.r, cell.c)) {
      const k = cellKey(n.r, n.c);
      if (used.has(k)) continue;
      const letter = board[cellIndex(n.r, n.c)] ?? '';
      if (!letter) continue;
      used.add(k);
      if (dfs(n, path + letter, used)) {
        return true;
      }
      used.delete(k);
    }
    return false;
  };

  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const letter = board[cellIndex(r, c)] ?? '';
      if (!letter) continue;
      if (dfs({ r, c }, letter, new Set([cellKey(r, c)]))) return true;
    }
  }
  return false;
}