import type { TujumanClueKind } from './tujuman-puzzle';

export type SanitizedClue = { clue: string; clue_kind: TujumanClueKind };

export type TujumanExtraClue = { kind: TujumanClueKind; text: string };

export const TUJUMAN_MORE_CLUES_MAX = 5;

export type ClueMeaningCandidate = {
  translation: string | null;
  definition: string | null;
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function pickSanitizedClue(
  lemma: string,
  translation: string | null,
  definition: string | null,
  isClean: (sanitized: string) => boolean = () => true,
): { clue: string; clue_kind: TujumanClueKind } | null {
  const picked = pickPrimaryAndMoreClues(
    lemma,
    [{ translation, definition }],
    isClean,
  );
  return picked.primary;
}

export function pickPrimaryAndMoreClues(
  lemma: string,
  candidates: readonly ClueMeaningCandidate[],
  isClean: (sanitized: string) => boolean = () => true,
  maxMore = TUJUMAN_MORE_CLUES_MAX,
): { primary: SanitizedClue | null; moreClues: TujumanExtraClue[] } {
  const all = collectSanitizedCluesFromCandidates(lemma, candidates, isClean);
  if (all.length === 0) {
    return { primary: null, moreClues: [] };
  }
  const primary = all[0]!;
  const moreClues = all.slice(1, 1 + maxMore).map((c) => ({
    kind: c.clue_kind,
    text: c.clue,
  }));
  return { primary, moreClues };
}

export function collectSanitizedCluesFromCandidates(
  lemma: string,
  candidates: readonly ClueMeaningCandidate[],
  isClean: (sanitized: string) => boolean = () => true,
): SanitizedClue[] {
  const seen = new Set<string>();
  const out: SanitizedClue[] = [];
  for (const c of candidates) {
    if (c.translation?.trim()) {
      pushSanitizedClue(
        lemma,
        c.translation,
        'translation',
        isClean,
        seen,
        out,
      );
    }
    if (c.definition?.trim() && c.definition !== '-') {
      pushSanitizedClue(
        lemma,
        c.definition,
        'definition',
        isClean,
        seen,
        out,
      );
    }
  }
  return out;
}

function pushSanitizedClue(
  lemma: string,
  rawText: string,
  clueKind: TujumanClueKind,
  isClean: (sanitized: string) => boolean,
  seen: Set<string>,
  out: SanitizedClue[],
): void {
  const trimmed = rawText.trim();
  if (!trimmed) return;
  // Cek kotor di teks asli dulu: buang lemma dulu bisa merusak frasa blocklist
  if (!isClean(trimmed)) return;
  const sanitized = sanitizeClueText(trimmed, lemma);
  if (!sanitized) return;
  if (!isClean(sanitized)) return;
  const key = sanitized.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ clue: sanitized, clue_kind: clueKind });
}

const CLUE_TOKEN = /[\p{L}\p{N}_]+/gu;

/** Token 1-3 kata, lowercase, untuk cocokkan lemma berlabel di kalimat. */
export function clueGrams(text: string, maxWords = 3): string[] {
  const tokens = text.toLowerCase().match(CLUE_TOKEN) ?? [];
  const grams: string[] = [];
  const nMax = Math.min(maxWords, tokens.length);
  for (let n = 1; n <= nMax; n++) {
    for (let i = 0; i + n <= tokens.length; i++) {
      grams.push(tokens.slice(i, i + n).join(' '));
    }
  }
  return grams;
}

/** Buang lemma sebagai token utuh dari petunjuk (case-insensitive). */
export function sanitizeClueText(clue: string, lemma: string): string | null {
  const trimmed = clue.trim();
  if (!trimmed) return null;
  const needle = lemma.trim();
  if (!needle) return trimmed;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])${escapeRegExp(needle)}(?![\\p{L}\\p{N}_])`,
    'giu',
  );
  const sanitized = trimmed.replace(pattern, '').replace(/\s+/g, ' ').trim();
  return sanitized.length > 0 ? sanitized : null;
}