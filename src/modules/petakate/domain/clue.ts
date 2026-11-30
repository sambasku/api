import type { PetakateClueKind } from './petakate-puzzle';

export function pickSanitizedClue(
  lemma: string,
  translation: string | null,
  definition: string | null,
): { clue: string; clue_kind: PetakateClueKind } | null {
  const candidates: { text: string; clue_kind: PetakateClueKind }[] = [];
  if (translation?.trim()) {
    candidates.push({ text: translation.trim(), clue_kind: 'translation' });
  }
  if (definition?.trim()) {
    candidates.push({ text: definition.trim(), clue_kind: 'definition' });
  }
  for (const c of candidates) {
    const sanitized = sanitizeClueText(c.text, lemma);
    if (sanitized) return { clue: sanitized, clue_kind: c.clue_kind };
  }
  return null;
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