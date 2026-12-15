export type TujumanClueKind = 'translation' | 'definition';

export interface TujumanPuzzleSnapshot {
  puzzle_id: string;
  word_id: string;
  lemma: string;
  letter_count: number;
  clue: string;
  clue_kind: TujumanClueKind;
  date?: string;
  mode?: 'daily' | 'practice';
}

export function tujumanDailySettingKey(date: string): string {
  return `petakate:${date}`;
}

export function tujumanPuzzleSettingKey(puzzleId: string): string {
  return `petakate:puzzle:${puzzleId}`;
}

export const TUJUMAN_HISTORY_ROUND_KEY = 'petakate:history_round';
export const TUJUMAN_INITIAL_LIVES = 6;