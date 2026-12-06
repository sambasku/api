import type { PetakateClueKind } from './petakate-puzzle';

export function pickSanitizedClue(
  lemma: string,
  translation: string | null,
  definition: string | null,
  isClean: (sanitized: string) => boolean = () => true,
): { clue: string; clue_kind: PetakateClueKind } | null {
  const candidates: { text: string; clue_kind: PetakateClueKind }[] = [];
  if (translation?.trim()) {
    candidates.push({ text: translation.trim(), clue_kind: 'translation' });
  }
  if (definition?.trim()) {
    candidates.push({ text: definition.trim(), clue_kind: 'definition' });
  }
  for (const c of candidates) {
    // Cek kotor di teks asli dulu: buang lemma dulu bisa merusak frasa blocklist
    // (mis. jawaban LARANG + clue "frasa larang" → "frasa" lolos).
    if (!isClean(c.text)) continue;
    const sanitized = sanitizeClueText(c.text, lemma);
    if (sanitized) return { clue: sanitized, clue_kind: c.clue_kind };
  }
  return null;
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

/** Buang substring lemma dari petunjuk (case-insensitive). */
export function sanitizeClueText(clue: string, lemma: string): string | null {
  const trimmed = clue.trim();
  if (!trimmed) return null;
  const needle = lemma.trim();
  if (!needle) return trimmed;
  const pattern = new RegExp(
    needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    'gi',
  );
  const sanitized = trimmed.replace(pattern, '').replace(/\s+/g, ' ').trim();
  return sanitized.length > 0 ? sanitized : null;
}