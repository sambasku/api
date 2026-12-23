import { describe, it, expect, beforeAll } from 'vitest';
import { config } from 'dotenv';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const LANG = ulid26('01TUJUMANLANGSMB');
const IDN = ulid26('01TUJUMANLANGIDN');
const WORD_BUKU = ulid26('01TUJUMANWORDBUKU');
const WORD_JATI = ulid26('01TUJUMANWORDJATI');
const WORD_KATA1 = ulid26('01TUJUMANWORDKAT1');
const WORD_SEMI = ulid26('01TUJUMANWORDSEMI');
const WORD_SIANGE = ulid26('01TUJUMANWORDSIAN');
const MEANING_BUKU = ulid26('01TUJUMANMEANBUKU');
const MEANING_JATI = ulid26('01TUJUMANMANJATI');
const MEANING_KATA1 = ulid26('01TUJUMANMEANKAT1');
const MEANING_SEMI = ulid26('01TUJUMANMEANSEMI');
const MEANING_SIANGE = ulid26('01TUJUMANMEANSIAN');
const TRANS_BUKU = ulid26('01TUJUMANTRANBUKU');
const TRANS_JATI = ulid26('01TUJUMANTRANJATI');
const TRANS_KATA1 = ulid26('01TUJUMANTRNKAT1');
const TRANS_SEMI = ulid26('01TUJUMANTRNSEMI');
const TRANS_SIANGE = ulid26('01TUJUMANTRNSIAN');
const PUZZLE_ID = ulid26('01TUJUMANPUZZLE01');
const PUZZLE_BAD = ulid26('01TUJUMANPUZZLEBAD');
const PUZZLE_BAD_GONE = ulid26('01TUJUMANPUZGONE1');
const PUZZLE_BAD_KEEP = ulid26('01TUJUMANPUZKEEP1');
const GUESS_WIN = ulid26('01TUJUMANGUESSWIN1');
const GUESS_BAD = ulid26('01TUJUMANGUESSBAD1');
const GUESS_IDEM = ulid26('01TUJUMANGUESSID1');
const GUESS_GONE = ulid26('01TUJUMANGUESSGONE1');
const PLAY_BAD_KEEP = ulid26('01TUJUMANPLAYKEEP1');
const DEVICE_INVALID = 'tujuman-e2e-invalid-dv';
const DEVICE_IDEM = 'tujuman-e2e-idem-dev01';
const DEVICE_WIN = 'tujuman-e2e-win-dev-001';

describe.skipIf(!hasTestDb)('Tujuman API', () => {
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
      tujumanDailyAssignments,
    } = await import('@/shared/database/drizzle/schema');
    const { truncateAll } = await import('@/shared/database/drizzle/test-utils');
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const { tujumanDailySettingKey, tujumanPuzzleSettingKey } = await import(
      '@/modules/tujuman/domain/tujuman-puzzle'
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
      CREATE TABLE IF NOT EXISTS petakate_daily_assignments (
        viewer_key text NOT NULL,
        daily_date text NOT NULL,
        puzzle_id text NOT NULL,
        word_id text NOT NULL,
        round integer NOT NULL,
        snapshot_json text NOT NULL,
        PRIMARY KEY (viewer_key, daily_date)
      );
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
      {
        id: WORD_SIANGE,
        languageId: LANG,
        lemma: "siange'",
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
      {
        id: MEANING_SIANGE,
        wordId: WORD_SIANGE,
        definition: 'siang hari',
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
      {
        id: TRANS_SIANGE,
        meaningId: MEANING_SIANGE,
        languageId: IDN,
        translationText: 'waktu siang',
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
        key: tujumanDailySettingKey(date),
        value: body,
        type: 'string',
        updatedAt: new Date(),
      },
      {
        key: tujumanPuzzleSettingKey(PUZZLE_ID),
        value: body,
        type: 'string',
        updatedAt: new Date(),
      },
    ]);
    await db.insert(tujumanDailyAssignments).values({
      viewerKey: 'd:tujuman-e2e-today-dev01',
      dailyDate: date,
      puzzleId: PUZZLE_ID,
      wordId: WORD_BUKU,
      round: 1,
      snapshotJson: body,
    });

    const appModule = await import('@/app');
    app = appModule.app;
  });

  it('pool mengecualikan lemma berpemisah dan non-huruf', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { TujumanRepositoryImpl } = await import(
      '@/modules/tujuman/infrastructure/tujuman.repository.impl'
    );
    const repo = new TujumanRepositoryImpl(
      getTestDb(),
      appSettingsRepo,
      commentBlocklistRepo,
    );
    const candidates = await repo.listPoolCandidates([], 1);
    const ids = new Set(candidates.map((c) => c.wordId));
    expect(ids.has(WORD_KATA1)).toBe(false);
    expect(ids.has(WORD_SEMI)).toBe(false);
    expect(ids.has(WORD_SIANGE)).toBe(false);
    expect(ids.has(WORD_BUKU)).toBe(true);
    expect(ids.has(WORD_JATI)).toBe(true);
  });

  it('pool BUKU punya more_clues terjemahan/definisi tanpa substring lemma', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { TujumanRepositoryImpl } = await import(
      '@/modules/tujuman/infrastructure/tujuman.repository.impl'
    );
    const repo = new TujumanRepositoryImpl(
      getTestDb(),
      appSettingsRepo,
      commentBlocklistRepo,
    );
    const candidates = await repo.listPoolCandidates([], 1);
    const hit = candidates.find((c) => c.wordId === WORD_BUKU);
    expect(hit).toBeDefined();
    expect(hit!.clueKind).toBe('translation');
    expect(hit!.moreClues.length).toBeGreaterThanOrEqual(1);
    const lemma = hit!.lemma.toLowerCase();
    for (const extra of hit!.moreClues) {
      expect(extra.text.toLowerCase()).not.toContain(lemma);
    }
    expect(hit!.clue.toLowerCase()).not.toContain(lemma);
  });

  it('GET today heal assignment lemma non-huruf seperti siange', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { tujumanDailyAssignments, appSettings } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const { tujumanPuzzleSettingKey } = await import(
      '@/modules/tujuman/domain/tujuman-puzzle'
    );
    const { eq } = await import('drizzle-orm');

    const date = wibDateString(new Date());
    const device = 'tujuman-e2e-heal-siange';
    const viewerKey = `d:${device}`;
    const badSnap = {
      puzzle_id: PUZZLE_BAD,
      word_id: WORD_SIANGE,
      lemma: "siange'",
      letter_count: 7,
      clue: 'waktu siang',
      clue_kind: 'translation' as const,
      date,
      mode: 'daily' as const,
    };
    const badBody = JSON.stringify(badSnap);
    const db = getTestDb();
    await db.insert(appSettings).values({
      key: tujumanPuzzleSettingKey(PUZZLE_BAD),
      value: badBody,
      type: 'string',
      updatedAt: new Date(),
    });
    await db.insert(tujumanDailyAssignments).values({
      viewerKey,
      dailyDate: date,
      puzzleId: PUZZLE_BAD,
      wordId: WORD_SIANGE,
      round: 1,
      snapshotJson: badBody,
    });

    const res = await app.request('/api/v1/tujuman/today', {
      headers: { 'X-Device-Id': device },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { puzzle_id: string; letter_count: number; clue: string } | null;
    };
    expect(body.data).not.toBeNull();
    expect(body.data!.puzzle_id).not.toBe(PUZZLE_BAD);
    expect(body.data!.letter_count).toBeGreaterThanOrEqual(4);
    expect(body.data!.letter_count).toBeLessThanOrEqual(8);

    const [row] = await db
      .select({ snapshotJson: tujumanDailyAssignments.snapshotJson })
      .from(tujumanDailyAssignments)
      .where(eq(tujumanDailyAssignments.viewerKey, viewerKey));
    const snap = JSON.parse(row?.snapshotJson ?? '{}') as { lemma?: string };
    expect(snap.lemma).toBeDefined();
    expect(snap.lemma).not.toBe("siange'");
    expect(/^[A-Za-z]+$/.test(snap.lemma!)).toBe(true);
  });

  it('POST guess pada snapshot non-huruf mengembalikan PUZZLE_GONE', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettings } = await import('@/shared/database/drizzle/schema');
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const { tujumanPuzzleSettingKey } = await import(
      '@/modules/tujuman/domain/tujuman-puzzle'
    );

    const date = wibDateString(new Date());
    const device = 'tujuman-e2e-guess-gone';
    const badSnap = {
      puzzle_id: PUZZLE_BAD_GONE,
      word_id: WORD_SIANGE,
      lemma: "siange'",
      letter_count: 7,
      clue: 'waktu siang',
      clue_kind: 'translation' as const,
      date,
      mode: 'daily' as const,
    };
    await getTestDb().insert(appSettings).values({
      key: tujumanPuzzleSettingKey(PUZZLE_BAD_GONE),
      value: JSON.stringify(badSnap),
      type: 'string',
      updatedAt: new Date(),
    });

    const res = await app.request('/api/v1/tujuman/guess', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': device,
      },
      body: JSON.stringify({
        puzzle_id: PUZZLE_BAD_GONE,
        guess: 'SIANGEX',
        guess_id: GUESS_GONE,
      }),
    });
    expect(res.status).toBe(410);
    const body = (await res.json()) as { error_code: string };
    expect(body.error_code).toBe('PUZZLE_GONE');
  });

  it('GET today tidak heal assignment jelek yang sudah lost', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { tujumanDailyAssignments, appSettings, tujumanPlays } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const { tujumanPuzzleSettingKey } = await import(
      '@/modules/tujuman/domain/tujuman-puzzle'
    );

    const date = wibDateString(new Date());
    const device = 'tujuman-e2e-keep-lost';
    const viewerKey = `d:${device}`;
    const badSnap = {
      puzzle_id: PUZZLE_BAD_KEEP,
      word_id: WORD_SIANGE,
      lemma: "siange'",
      letter_count: 7,
      clue: 'waktu siang',
      clue_kind: 'translation' as const,
      date,
      mode: 'daily' as const,
    };
    const badBody = JSON.stringify(badSnap);
    const db = getTestDb();
    await db.insert(appSettings).values({
      key: tujumanPuzzleSettingKey(PUZZLE_BAD_KEEP),
      value: badBody,
      type: 'string',
      updatedAt: new Date(),
    });
    await db.insert(tujumanDailyAssignments).values({
      viewerKey,
      dailyDate: date,
      puzzleId: PUZZLE_BAD_KEEP,
      wordId: WORD_SIANGE,
      round: 1,
      snapshotJson: badBody,
    });
    await db.insert(tujumanPlays).values({
      id: PLAY_BAD_KEEP,
      puzzleId: PUZZLE_BAD_KEEP,
      viewerKey,
      mode: 'daily',
      dailyDate: date,
      remaining: 0,
      status: 'lost',
      guessesJson: [],
      solutionLemma: "siange'",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request('/api/v1/tujuman/today', {
      headers: { 'X-Device-Id': device },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        puzzle_id: string;
        play: { status: string; solution?: string };
      } | null;
    };
    expect(body.data).not.toBeNull();
    expect(body.data!.puzzle_id).toBe(PUZZLE_BAD_KEEP);
    expect(body.data!.play.status).toBe('lost');
    expect(body.data!.play.solution).toBe("siange'");
  });

  it('GET practice tidak memilih lemma berpemisah dan tidak membuat harian', async () => {
    const device = 'tujuman-e2e-practice-pool';
    const res = await app.request('/api/v1/tujuman/practice', {
      headers: { 'X-Device-Id': device },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { puzzle_id: string; letter_count: number } | null;
    };
    expect(body.data).not.toBeNull();
    expect(body.data!.letter_count).toBe(4);

    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettings, tujumanDailyAssignments } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { eq } = await import('drizzle-orm');
    const { tujumanPuzzleSettingKey } = await import(
      '@/modules/tujuman/domain/tujuman-puzzle'
    );
    const db = getTestDb();
    const assigned = await db
      .select({ viewerKey: tujumanDailyAssignments.viewerKey })
      .from(tujumanDailyAssignments)
      .where(eq(tujumanDailyAssignments.viewerKey, `d:${device}`));
    expect(assigned).toHaveLength(0);

    const [stored] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, tujumanPuzzleSettingKey(body.data!.puzzle_id)))
      .limit(1);
    const snap = JSON.parse(stored?.value ?? '{}') as { lemma?: string };
    expect(['BUKU', 'JATI']).toContain(snap.lemma);

    const win = await app.request('/api/v1/tujuman/guess', {
      method: 'POST',
      headers: {
        'X-Device-Id': device,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        puzzle_id: body.data!.puzzle_id,
        guess: snap.lemma,
        guess_id: ulid26('01TUJUMANGUESSPRA1'),
      }),
    });
    const winBody = (await win.json()) as {
      data: { play_status: string; solution: string | null };
    };
    expect(winBody.data.play_status).toBe('won');
    expect(winBody.data.solution).toBe(snap.lemma);
  });

  it('GET practice melanjutkan sesi in_progress lalu puzzle baru setelah menang', async () => {
    const device = 'tujuman-e2e-practice-resume';
    const res1 = await app.request('/api/v1/tujuman/practice', {
      headers: { 'X-Device-Id': device },
    });
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as {
      data: {
        puzzle_id: string;
        resumed?: boolean;
        play: { guesses: unknown[]; status: string };
      } | null;
    };
    expect(body1.data).not.toBeNull();
    expect(body1.data!.resumed).toBeUndefined();
    const puzzleId = body1.data!.puzzle_id;

    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettings } = await import('@/shared/database/drizzle/schema');
    const { eq } = await import('drizzle-orm');
    const { tujumanPuzzleSettingKey } = await import(
      '@/modules/tujuman/domain/tujuman-puzzle'
    );
    const db = getTestDb();
    const [stored] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, tujumanPuzzleSettingKey(puzzleId)))
      .limit(1);
    const snap = JSON.parse(stored?.value ?? '{}') as { lemma?: string };
    const wrong = snap.lemma === 'BUKU' ? 'JATI' : 'BUKU';

    const guessRes = await app.request('/api/v1/tujuman/guess', {
      method: 'POST',
      headers: {
        'X-Device-Id': device,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        puzzle_id: puzzleId,
        guess: wrong,
        guess_id: ulid26('01TUJUMANPRACTICEG1'),
      }),
    });
    expect(guessRes.status).toBe(200);
    const guessBody = (await guessRes.json()) as {
      data: { play_status: string; remaining: number };
    };
    expect(guessBody.data.play_status).toBe('in_progress');
    expect(guessBody.data.remaining).toBe(5);

    const res2 = await app.request('/api/v1/tujuman/practice', {
      headers: { 'X-Device-Id': device },
    });
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as {
      data: {
        puzzle_id: string;
        resumed?: boolean;
        play: { guesses: unknown[] };
      } | null;
    };
    expect(body2.data!.puzzle_id).toBe(puzzleId);
    expect(body2.data!.resumed).toBe(true);
    expect(body2.data!.play.guesses.length).toBe(1);

    const winRes = await app.request('/api/v1/tujuman/guess', {
      method: 'POST',
      headers: {
        'X-Device-Id': device,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        puzzle_id: puzzleId,
        guess: snap.lemma,
        guess_id: ulid26('01TUJUMANPRACTICEG2'),
      }),
    });
    expect(winRes.status).toBe(200);
    const winBody = (await winRes.json()) as {
      data: { play_status: string };
    };
    expect(winBody.data.play_status).toBe('won');

    const res3 = await app.request('/api/v1/tujuman/practice', {
      headers: { 'X-Device-Id': device },
    });
    expect(res3.status).toBe(200);
    const body3 = (await res3.json()) as {
      data: { puzzle_id: string; resumed?: boolean } | null;
    };
    expect(body3.data!.puzzle_id).not.toBe(puzzleId);
    expect(body3.data!.resumed).toBeUndefined();
  });

  it('GET today tanpa lemma di wire', async () => {
    const res = await app.request('/api/v1/tujuman/today', {
      headers: { 'X-Device-Id': 'tujuman-e2e-today-dev01' },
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
    const res = await app.request('/api/v1/tujuman/guess', {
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
    const res1 = await app.request('/api/v1/tujuman/guess', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const res2 = await app.request('/api/v1/tujuman/guess', {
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
    const res = await app.request('/api/v1/tujuman/guess', {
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

  it('retry tebakan menang dengan guess_id sama tetap dapat hasil menang', async () => {
    const guess = (guessId: string) =>
      app.request('/api/v1/tujuman/guess', {
        method: 'POST',
        headers: { 'X-Device-Id': DEVICE_WIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ puzzle_id: PUZZLE_ID, guess: 'BUKU', guess_id: guessId }),
      });

    const retry = await guess(GUESS_WIN);
    expect(retry.status).toBe(200);
    const body = (await retry.json()) as {
      data: { play_status: string; solution: string | null };
    };
    expect(body.data.play_status).toBe('won');
    expect(body.data.solution).toBe('BUKU');

    const other = await guess(ulid26('01TUJUMANGUESSWIN2'));
    expect(other.status).toBe(409);
  });

  it('dua device beda puzzle, device yang sama stabil', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { words, meanings, meaningTranslations } = await import(
      '@/shared/database/drizzle/schema'
    );
    const db = getTestDb();
    const extra = [
      { id: ulid26('01TUJUMANWORDRUMA'), lemma: 'RUMA', meaning: ulid26('01TUJUMANMEANRUMA'), trans: ulid26('01TUJUMANTRANRUMA') },
      { id: ulid26('01TUJUMANWORDPOHO'), lemma: 'POHO', meaning: ulid26('01TUJUMANMEANPOHO'), trans: ulid26('01TUJUMANTRANPOHO') },
    ];
    await db.insert(words).values(
      extra.map((row) => ({
        id: row.id,
        languageId: LANG,
        lemma: row.lemma,
        status: 'published' as const,
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word' as const,
        lemmaAllowsComma: false,
      })),
    );
    await db.insert(meanings).values(
      extra.map((row) => ({
        id: row.meaning,
        wordId: row.id,
        definition: 'makna aman',
        status: 'published' as const,
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: true,
      })),
    );
    await db.insert(meaningTranslations).values(
      extra.map((row) => ({
        id: row.trans,
        meaningId: row.meaning,
        languageId: IDN,
        translationText: 'padanan aman',
      })),
    );

    const deviceA = 'tujuman-e2e-daily-user-a';
    const deviceB = 'tujuman-e2e-daily-user-b';
    const first = await app.request('/api/v1/tujuman/today', {
      headers: { 'X-Device-Id': deviceA },
    });
    const second = await app.request('/api/v1/tujuman/today', {
      headers: { 'X-Device-Id': deviceA },
    });
    const other = await app.request('/api/v1/tujuman/today', {
      headers: { 'X-Device-Id': deviceB },
    });
    const a1 = (await first.json()) as { data: { puzzle_id: string } | null };
    const a2 = (await second.json()) as { data: { puzzle_id: string } | null };
    const b = (await other.json()) as { data: { puzzle_id: string } | null };
    expect(a1.data).not.toBeNull();
    expect(a2.data?.puzzle_id).toBe(a1.data!.puzzle_id);
    expect(b.data).not.toBeNull();
    expect(b.data!.puzzle_id).not.toBe(a1.data!.puzzle_id);

    const { tujumanDailyAssignments } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { eq } = await import('drizzle-orm');
    const load = async (device: string) => {
      const [row] = await db
        .select({ snapshotJson: tujumanDailyAssignments.snapshotJson })
        .from(tujumanDailyAssignments)
        .where(eq(tujumanDailyAssignments.viewerKey, `d:${device}`))
        .limit(1);
      return JSON.parse(row?.snapshotJson ?? '{}') as {
        lemma: string;
        puzzle_id: string;
      };
    };
    const snapA = await load(deviceA);
    const snapB = await load(deviceB);
    expect(snapA.lemma).not.toBe(snapB.lemma);

    const win = async (device: string, puzzleId: string, lemma: string, guessId: string) => {
      const res = await app.request('/api/v1/tujuman/guess', {
        method: 'POST',
        headers: {
          'X-Device-Id': device,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          puzzle_id: puzzleId,
          guess: lemma,
          guess_id: guessId,
        }),
      });
      return (await res.json()) as {
        data: { play_status: string; solution: string | null };
      };
    };
    const wonA = await win(deviceA, snapA.puzzle_id, snapA.lemma, ulid26('01TUJUMANGUESSDAILYA'));
    const wonB = await win(deviceB, snapB.puzzle_id, snapB.lemma, ulid26('01TUJUMANGUESSDAILYB'));
    expect(wonA.data.play_status).toBe('won');
    expect(wonB.data.play_status).toBe('won');
    expect(wonA.data.solution).not.toBe(wonB.data.solution);
  });

  it('label kasar, seksual, diskriminatif tidak masuk pool harian', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { words, meanings, meaningTranslations } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { TujumanRepositoryImpl } = await import(
      '@/modules/tujuman/infrastructure/tujuman.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const kasar = ulid26('01TUJUMANWORDKASR');
    const seksual = ulid26('01TUJUMANWORDSEKS');
    const diskriminatif = ulid26('01TUJUMANWORDDISK');
    const bad = [
      { id: kasar, lemma: 'KASR', label: 'kasar' as const },
      { id: seksual, lemma: 'SEKS', label: 'seksual' as const },
      { id: diskriminatif, lemma: 'DISK', label: 'diskriminatif' as const },
    ];
    await db.insert(words).values(
      bad.map((row) => ({
        id: row.id,
        languageId: LANG,
        lemma: row.lemma,
        status: 'published' as const,
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word' as const,
        lemmaAllowsComma: false,
        usageLabels: [row.label],
      })),
    );
    await db.insert(meanings).values(
      bad.map((row) => ({
        id: ulid26(`01TUJUMANMEAN${row.lemma}`),
        wordId: row.id,
        definition: 'makna terlarang',
        status: 'published' as const,
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: true,
      })),
    );
    await db.insert(meaningTranslations).values(
      bad.map((row) => ({
        id: ulid26(`01TUJUMANTRAN${row.lemma}`),
        meaningId: ulid26(`01TUJUMANMEAN${row.lemma}`),
        languageId: IDN,
        translationText: 'padanan terlarang',
      })),
    );

    const repo = new TujumanRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
    const candidates = await repo.listPoolCandidates([], 1);
    const ids = new Set(candidates.map((c) => c.wordId));
    expect(ids.has(kasar)).toBe(false);
    expect(ids.has(seksual)).toBe(false);
    expect(ids.has(diskriminatif)).toBe(false);

    const picked = await repo.pickDailyCandidate(1, wibDateString(new Date()));
    const banned = new Set([kasar, seksual, diskriminatif]);
    expect(picked == null || !banned.has(picked.wordId)).toBe(true);
  });

  it('request tanpa device id tidak membakar history', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { tujumanHistory, tujumanDailyAssignments } = await import(
      '@/shared/database/drizzle/schema'
    );
    const db = getTestDb();
    const historyBefore = await db.select({ wordId: tujumanHistory.wordId }).from(tujumanHistory);
    const assignBefore = await db
      .select({ viewerKey: tujumanDailyAssignments.viewerKey })
      .from(tujumanDailyAssignments);
    const res = await app.request('/api/v1/tujuman/today');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown };
    expect(body.data).toBeNull();
    const historyAfter = await db.select({ wordId: tujumanHistory.wordId }).from(tujumanHistory);
    const assignAfter = await db
      .select({ viewerKey: tujumanDailyAssignments.viewerKey })
      .from(tujumanDailyAssignments);
    expect(historyAfter).toHaveLength(historyBefore.length);
    expect(assignAfter).toHaveLength(assignBefore.length);
  });

  it('alias /api/v1/petakate/today masih dilayani', async () => {
    const res = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': 'device-alias-petakate' },
    });
    expect(res.status).toBe(200);
  });

  it('padanan yang memuat lemma kasar jatuh ke definisi', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { words, meanings, meaningTranslations } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { TujumanRepositoryImpl } = await import(
      '@/modules/tujuman/infrastructure/tujuman.repository.impl'
    );
    const db = getTestDb();
    const rough = ulid26('01TUJUMANWORDKSTK');
    const clean = ulid26('01TUJUMANWORDRAPI');
    const roughMeaning = ulid26('01TUJUMANMEANKSTK');
    const cleanMeaning = ulid26('01TUJUMANMEANRAPI');
    await db.insert(words).values([
      {
        id: rough,
        languageId: LANG,
        lemma: 'kasartok',
        status: 'published',
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word',
        lemmaAllowsComma: false,
        usageLabels: ['kasar'],
      },
      {
        id: clean,
        languageId: LANG,
        lemma: 'RAPI',
        status: 'published',
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word',
        lemmaAllowsComma: false,
      },
    ]);
    await db.insert(meanings).values([
      {
        id: roughMeaning,
        wordId: rough,
        definition: 'makna kasar',
        status: 'published',
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: false,
      },
      {
        id: cleanMeaning,
        wordId: clean,
        definition: 'alat aman di rumah',
        status: 'published',
        isVerified: true,
        isHaveDefinition: true,
        isHaveTranslation: true,
      },
    ]);
    await db.insert(meaningTranslations).values({
      id: ulid26('01TUJUMANTRANRAPI'),
      meaningId: cleanMeaning,
      languageId: IDN,
      translationText: 'alat kasartok di rumah',
    });

    const repo = new TujumanRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
    const candidates = await repo.listPoolCandidates([], 1);
    const hit = candidates.find((c) => c.wordId === clean);
    expect(hit?.clueKind).toBe('definition');
    expect(hit?.clue).toBe('alat aman di rumah');
  });

  it('kalimat yang memuat wordlist blokir tidak masuk pool', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { words, meanings, meaningTranslations, commentBlocklistWords } =
      await import('@/shared/database/drizzle/schema');
    const { TujumanRepositoryImpl } = await import(
      '@/modules/tujuman/infrastructure/tujuman.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const dirty = ulid26('01TUJUMANWORDKOTR');
    const meaningId = ulid26('01TUJUMANMEANKOTR');
    await db.insert(commentBlocklistWords).values({
      id: ulid26('01TUJUMANBLKFRASA'),
      word: 'frasa larang',
    });
    await db.insert(words).values({
      id: dirty,
      languageId: LANG,
      lemma: 'KOTOR',
      status: 'published',
      isVerified: true,
      verifiedAt: new Date(),
      wordType: 'word',
      lemmaAllowsComma: false,
    });
    await db.insert(meanings).values({
      id: meaningId,
      wordId: dirty,
      definition: 'juga frasa larang di sana',
      status: 'published',
      isVerified: true,
      isHaveDefinition: true,
      isHaveTranslation: true,
    });
    await db.insert(meaningTranslations).values({
      id: ulid26('01TUJUMANTRANKOTR'),
      meaningId,
      languageId: IDN,
      translationText: 'ada frasa larang di sini',
    });

    const repo = new TujumanRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
    const candidates = await repo.listPoolCandidates([], 1);
    expect(candidates.some((c) => c.wordId === dirty)).toBe(false);
    const picked = await repo.pickDailyCandidate(1, wibDateString(new Date()));
    expect(picked == null || picked.wordId !== dirty).toBe(true);
  });

  it('frasa blocklist tidak lolos walau lemma jawaban memotong frasa', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { words, meanings, meaningTranslations, commentBlocklistWords } =
      await import('@/shared/database/drizzle/schema');
    const { TujumanRepositoryImpl } = await import(
      '@/modules/tujuman/infrastructure/tujuman.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const answer = ulid26('01TUJUMANWORDLRNG');
    const meaningId = ulid26('01TUJUMANMEANLRNG');
    await db.insert(commentBlocklistWords).values({
      id: ulid26('01TUJUMANBLKFRASL'),
      word: 'frasa larang',
    });
    await db.insert(words).values({
      id: answer,
      languageId: LANG,
      lemma: 'LARANG',
      status: 'published',
      isVerified: true,
      verifiedAt: new Date(),
      wordType: 'word',
      lemmaAllowsComma: false,
    });
    await db.insert(meanings).values({
      id: meaningId,
      wordId: answer,
      definition: 'ada frasa larang di situ',
      status: 'published',
      isVerified: true,
      isHaveDefinition: true,
      isHaveTranslation: true,
    });
    await db.insert(meaningTranslations).values({
      id: ulid26('01TUJUMANTRANLRNG'),
      meaningId,
      languageId: IDN,
      translationText: 'ada frasa larang di sini',
    });

    const repo = new TujumanRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
    const candidates = await repo.listPoolCandidates([], 1);
    expect(candidates.some((c) => c.wordId === answer)).toBe(false);
    const picked = await repo.pickDailyCandidate(1, wibDateString(new Date()));
    expect(picked == null || picked.wordId !== answer).toBe(true);
  });

  it('lemma jawaban di wordlist blokir tidak masuk pool', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { words, meanings, meaningTranslations, commentBlocklistWords } =
      await import('@/shared/database/drizzle/schema');
    const { TujumanRepositoryImpl } = await import(
      '@/modules/tujuman/infrastructure/tujuman.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const blocked = ulid26('01TUJUMANWORDZZBL');
    const meaningId = ulid26('01TUJUMANMEANZZBL');
    await db.insert(commentBlocklistWords).values({
      id: ulid26('01TUJUMANBLKZZBLK'),
      word: 'zzblok',
    });
    await db.insert(words).values({
      id: blocked,
      languageId: LANG,
      lemma: 'ZZBLOK',
      status: 'published',
      isVerified: true,
      verifiedAt: new Date(),
      wordType: 'word',
      lemmaAllowsComma: false,
    });
    await db.insert(meanings).values({
      id: meaningId,
      wordId: blocked,
      definition: 'makna yang aman',
      status: 'published',
      isVerified: true,
      isHaveDefinition: true,
      isHaveTranslation: true,
    });
    await db.insert(meaningTranslations).values({
      id: ulid26('01TUJUMANTRANZZBL'),
      meaningId,
      languageId: IDN,
      translationText: 'arti yang aman',
    });

    const repo = new TujumanRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
    const candidates = await repo.listPoolCandidates([], 1);
    expect(candidates.some((c) => c.wordId === blocked)).toBe(false);
    const picked = await repo.pickDailyCandidate(1, wibDateString(new Date()));
    expect(picked == null || picked.wordId !== blocked).toBe(true);
  });
});