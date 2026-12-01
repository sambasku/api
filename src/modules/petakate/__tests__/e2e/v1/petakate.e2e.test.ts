import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const LANG = ulid26('01PETAKATELANGSMB');
const IDN = ulid26('01PETAKATELANGIDN');
const WORD_BUKU = ulid26('01PETAKATEWORDBUKU');
const WORD_JATI = ulid26('01PETAKATEWORDJATI');
const WORD_KATA1 = ulid26('01PETAKATEWORDKAT1');
const WORD_SEMI = ulid26('01PETAKATEWORDSEMI');
const MEANING_BUKU = ulid26('01PETAKATEMEANBUKU');
const MEANING_JATI = ulid26('01PETAKATEMANJATI');
const MEANING_KATA1 = ulid26('01PETAKATEMEANKAT1');
const MEANING_SEMI = ulid26('01PETAKATEMEANSEMI');
const TRANS_BUKU = ulid26('01PETAKATETRANBUKU');
const TRANS_JATI = ulid26('01PETAKATETRANJATI');
const TRANS_KATA1 = ulid26('01PETAKATETRNKAT1');
const TRANS_SEMI = ulid26('01PETAKATETRNSEMI');
const PUZZLE_ID = ulid26('01PETAKATEPUZZLE01');
const GUESS_WIN = ulid26('01PETAKATEGUESSWIN1');
const GUESS_BAD = ulid26('01PETAKATEGUESSBAD1');
const GUESS_IDEM = ulid26('01PETAKATEGUESSID1');
const DEVICE_INVALID = 'petakate-e2e-invalid-dv';
const DEVICE_IDEM = 'petakate-e2e-idem-dev01';
const DEVICE_WIN = 'petakate-e2e-win-dev-001';

describe.skipIf(!hasTestDb)('Petakate API', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;

  beforeAll(async () => {
    const { getTestDb, getTestClient } = await import(
      '@/shared/database/drizzle/test-client'
    );
    const {
      languages,
      words,
      meanings,
      meaningTranslations,
      appSettings,
    } = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const { petakateDailySettingKey, petakatePuzzleSettingKey } = await import(
      '@/modules/petakate/domain/petakate-puzzle'
    );

    const db = getTestDb();
    // AppDatabase tidak expose $client - DDL lewat raw libsql client.
    await getTestClient().executeMultiple(`
      CREATE TABLE IF NOT EXISTS petakate_history (
        word_id text PRIMARY KEY NOT NULL REFERENCES words(id),
        used_on text NOT NULL,
        round integer NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS petakate_plays (
        id text PRIMARY KEY NOT NULL,
        puzzle_id text NOT NULL,
        viewer_key text NOT NULL,
        mode text NOT NULL,
        daily_date text,
        remaining integer NOT NULL DEFAULT 6,
        status text NOT NULL DEFAULT 'in_progress',
        guesses_json text NOT NULL DEFAULT '[]',
        solution_lemma text,
        created_at integer NOT NULL,
        updated_at integer NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS petakate_plays_puzzle_viewer_uidx
        ON petakate_plays (puzzle_id, viewer_key);
      CREATE TABLE IF NOT EXISTS petakate_guesses (
        guess_id text PRIMARY KEY NOT NULL,
        play_id text NOT NULL REFERENCES petakate_plays(id),
        created_at integer NOT NULL
      );
      CREATE TABLE IF NOT EXISTS petakate_dict_misses (
        id text PRIMARY KEY NOT NULL,
        normalized_lemma text NOT NULL,
        hit_count integer NOT NULL DEFAULT 1,
        has_pending_contribution integer NOT NULL DEFAULT 0,
        pending_contribution_id text,
        sample_puzzle_id text,
        first_seen_at integer NOT NULL,
        last_seen_at integer NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS petakate_dict_misses_lemma_uidx
        ON petakate_dict_misses (normalized_lemma);
    `);
    await truncateAll(db);

    const date = wibDateString(new Date());
    await db.insert(languages).values([
      { id: LANG, code: 'smb', name: 'Sambas' },
      { id: IDN, code: 'id', name: 'Indonesia' },
    ]);
    await db.insert(words).values([
      {
        id: WORD_BUKU,
        languageId: LANG,
        lemma: 'BUKU',
        status: 'published',
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word',
        lemmaAllowsComma: false,
      },
      {
        id: WORD_JATI,
        languageId: LANG,
        lemma: 'JATI',
        status: 'published',
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word',
        lemmaAllowsComma: false,
      },
      {
        id: WORD_KATA1,
        languageId: LANG,
        lemma: 'kata 1',
        status: 'published',
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word',
        lemmaAllowsComma: false,
      },
      {
        id: WORD_SEMI,
        languageId: LANG,
        lemma: 'semi-ada',
        status: 'published',
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word',
        lemmaAllowsComma: false,
      },
    ]);
    await db.insert(meanings).values([
      {
        id: MEANING_BUKU,
        wordId: WORD_BUKU,
        definition: 'benda untuk baca',
        status: 'published',
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: true,
      },
      {
        id: MEANING_JATI,
        wordId: WORD_JATI,
        definition: 'kayu keras',
        status: 'published',
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: true,
      },
      {
        id: MEANING_KATA1,
        wordId: WORD_KATA1,
        definition: 'satu kata',
        status: 'published',
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: true,
      },
      {
        id: MEANING_SEMI,
        wordId: WORD_SEMI,
        definition: 'setengah ada',
        status: 'published',
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: true,
      },
    ]);
    await db.insert(meaningTranslations).values([
      {
        id: TRANS_BUKU,
        meaningId: MEANING_BUKU,
        languageId: IDN,
        translationText: 'tempat menyimpan tulisan',
      },
      {
        id: TRANS_JATI,
        meaningId: MEANING_JATI,
        languageId: IDN,
        translationText: 'jenis kayu keras',
      },
      {
        id: TRANS_KATA1,
        meaningId: MEANING_KATA1,
        languageId: IDN,
        translationText: 'contoh kata angka',
      },
      {
        id: TRANS_SEMI,
        meaningId: MEANING_SEMI,
        languageId: IDN,
        translationText: 'tidak sepenuhnya ada',
      },
    ]);

    const snapshot = {
      puzzle_id: PUZZLE_ID,
      word_id: WORD_BUKU,
      lemma: 'BUKU',
      letter_count: 4,
      clue: 'tempat menyimpan tulisan',
      clue_kind: 'translation',
      date,
      mode: 'daily',
    };
    const body = JSON.stringify(snapshot);
    await db.insert(appSettings).values([
      {
        key: petakateDailySettingKey(date),
        value: body,
        type: 'string',
        updatedAt: new Date(),
      },
      {
        key: petakatePuzzleSettingKey(PUZZLE_ID),
        value: body,
        type: 'string',
        updatedAt: new Date(),
      },
    ]);

    const appModule = await import('@/app');
    app = appModule.app;
  });

  it('pool mengecualikan lemma berpemisah', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo } = await import('@/composition/container');
    const { PetakateRepositoryImpl } = await import(
      '@/modules/petakate/infrastructure/petakate.repository.impl'
    );
    const repo = new PetakateRepositoryImpl(getTestDb(), appSettingsRepo);
    const candidates = await repo.listPoolCandidates([], 1);
    const ids = new Set(candidates.map((c) => c.wordId));
    expect(ids.has(WORD_KATA1)).toBe(false);
    expect(ids.has(WORD_SEMI)).toBe(false);
    expect(ids.has(WORD_BUKU)).toBe(true);
    expect(ids.has(WORD_JATI)).toBe(true);
  });

  it('GET practice tidak memilih lemma berpemisah', async () => {
    const res = await app.request('/api/v1/petakate/practice', {
      headers: { 'X-Device-Id': 'petakate-e2e-practice-pool' },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { puzzle_id: string; letter_count: number } | null;
    };
    expect(body.data).not.toBeNull();
    expect(body.data!.letter_count).toBe(4);
    const win = await app.request('/api/v1/petakate/guess', {
      method: 'POST',
      headers: {
        'X-Device-Id': 'petakate-e2e-practice-pool',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        puzzle_id: body.data!.puzzle_id,
        guess: 'JATI',
        guess_id: ulid26('01PETAKATEGUESSPRA1'),
      }),
    });
    const winBody = (await win.json()) as {
      data: { play_status: string; solution: string | null };
    };
    expect(winBody.data.play_status).toBe('won');
    expect(winBody.data.solution).toBe('JATI');
  });

  it('GET today tanpa lemma di wire', async () => {
    const res = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': 'petakate-e2e-today-dev01' },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { puzzle_id: string; lemma?: string; play: { remaining: number } };
    };
    expect(body.data.puzzle_id).toBe(PUZZLE_ID);
    expect(body.data.lemma).toBeUndefined();
    expect(body.data.play.remaining).toBe(6);
  });

  it('NOT_IN_DICT tetap ok: tiles + nyawa berkurang + flag', async () => {
    const res = await app.request('/api/v1/petakate/guess', {
      method: 'POST',
      headers: {
        'X-Device-Id': DEVICE_INVALID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        puzzle_id: PUZZLE_ID,
        guess: 'ZZZZ',
        guess_id: GUESS_BAD,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        status: string;
        remaining: number;
        not_in_dict?: boolean;
        tiles: string[] | null;
      };
    };
    expect(body.data.status).toBe('ok');
    expect(body.data.not_in_dict).toBe(true);
    expect(body.data.remaining).toBe(5);
    expect(body.data.tiles).toHaveLength(4);
  });

  it('guess_id idempotent pada tebakan valid', async () => {
    const payload = {
      puzzle_id: PUZZLE_ID,
      guess: 'JATI',
      guess_id: GUESS_IDEM,
    };
    const headers = {
      'X-Device-Id': DEVICE_IDEM,
      'Content-Type': 'application/json',
    };
    const res1 = await app.request('/api/v1/petakate/guess', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const res2 = await app.request('/api/v1/petakate/guess', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const body1 = (await res1.json()) as { data: { remaining: number } };
    const body2 = (await res2.json()) as { data: { remaining: number } };
    expect(body1.data.remaining).toBe(5);
    expect(body2.data.remaining).toBe(5);
  });

  it('POST guess menang mengembalikan solution', async () => {
    const res = await app.request('/api/v1/petakate/guess', {
      method: 'POST',
      headers: {
        'X-Device-Id': DEVICE_WIN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        puzzle_id: PUZZLE_ID,
        guess: 'BUKU',
        guess_id: GUESS_WIN,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        play_status: string;
        solution: string | null;
        tiles: string[];
      };
    };
    expect(body.data.play_status).toBe('won');
    expect(body.data.solution).toBe('BUKU');
    expect(body.data.tiles).toEqual(['correct', 'correct', 'correct', 'correct']);
  });
});