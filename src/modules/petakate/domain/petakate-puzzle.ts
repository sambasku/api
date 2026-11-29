export type PetakateClueKind = 'translation' | 'definition';

export interface PetakatePuzzleSnapshot {
  puzzle_id: string;
  word_id: string;
  lemma: string;
  letter_count: number;
  clue: string;
  clue_kind: PetakateClueKind;
  date?: string;
  mode?: 'daily' | 'practice';
}

export function petakateDailySettingKey(date: string): string {
  return `petakate:${date}`;
}

export function petakatePuzzleSettingKey(puzzleId: string): string {
  return `petakate:puzzle:${puzzleId}`;
}

export const PETAKATE_HISTORY_ROUND_KEY = 'petakate:history_round';
export const PETAKATE_INITIAL_LIVES = 6;