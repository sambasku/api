export const MERANGKAI_ROWS = 6;
export const MERANGKAI_COLS = 6;
export const MERANGKAI_CELL_COUNT = MERANGKAI_ROWS * MERANGKAI_COLS;

export const MERANGKAI_MIN_WORD_LEN = 3;
export const MERANGKAI_MAX_WORD_LEN = 8;
export const MERANGKAI_SEED_WORD_COUNT = 3;

export const MERANGKAI_CHALLENGE_TARGET = 5;
export const MERANGKAI_CHALLENGE_SECONDS = 90;

/** Pass A refill attempts before Pass B seed. */
export const MERANGKAI_REFILL_PASS_A_ATTEMPTS = 32;

export const MERANGKAI_RESERVE_QUEUE_MIN = 20;

/** Combo: 3 valid words within this window (ms). */
export const MERANGKAI_COMBO_WINDOW_MS = 12_000;
export const MERANGKAI_COMBO_BONUS_SECONDS = 5;

/** Skip dict miss if same lemma logged within window. */
export const MERANGKAI_MISS_DEDUPE_MS = 5_000;

/** Max baris merangkai_submits per sesi dalam jendela (anti spam submit). */
export const MERANGKAI_SUBMIT_WINDOW_MS = 60 * 60 * 1000;
export const MERANGKAI_MAX_SUBMITS_PER_SESSION_WINDOW = 300;

/** Gate pool audit: minimum lemmas eligible for Merangkai. */
export const MERANGKAI_POOL_MIN_COUNT = 500;