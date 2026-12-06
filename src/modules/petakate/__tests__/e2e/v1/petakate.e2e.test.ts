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
      petakateDailyAssignments,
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
    await db.insert(petakateDailyAssignments).values({
      viewerKey: 'd:petakate-e2e-today-dev01',
      dailyDate: date,
      puzzleId: PUZZLE_ID,
      wordId: WORD_BUKU,
      round: 1,
      snapshotJson: body,
    });

    const appModule = await import('@/app');
    app = appModule.app;
  });

  it('pool mengecualikan lemma berpemisah', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { PetakateRepositoryImpl } = await import(
      '@/modules/petakate/infrastructure/petakate.repository.impl'
    );
    const repo = new PetakateRepositoryImpl(
      getTestDb(),
      appSettingsRepo,
      commentBlocklistRepo,
    );
    const candidates = await repo.listPoolCandidates([], 1);
    const ids = new Set(candidates.map((c) => c.wordId));
    expect(ids.has(WORD_KATA1)).toBe(false);
    expect(ids.has(WORD_SEMI)).toBe(false);
    expect(ids.has(WORD_BUKU)).toBe(true);
    expect(ids.has(WORD_JATI)).toBe(true);
  });

  it('GET practice tidak memilih lemma berpemisah dan tidak membuat harian', async () => {
    const device = 'petakate-e2e-practice-pool';
    const res = await app.request('/api/v1/petakate/practice', {
      headers: { 'X-Device-Id': device },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { puzzle_id: string; letter_count: number } | null;
    };
    expect(body.data).not.toBeNull();
    expect(body.data!.letter_count).toBe(4);

    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettings, petakateDailyAssignments } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { eq } = await import('drizzle-orm');
    const { petakatePuzzleSettingKey } = await import(
      '@/modules/petakate/domain/petakate-puzzle'
    );
    const db = getTestDb();
    const assigned = await db
      .select({ viewerKey: petakateDailyAssignments.viewerKey })
      .from(petakateDailyAssignments)
      .where(eq(petakateDailyAssignments.viewerKey, `d:${device}`));
    expect(assigned).toHaveLength(0);

    const [stored] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, petakatePuzzleSettingKey(body.data!.puzzle_id)))
      .limit(1);
    const snap = JSON.parse(stored?.value ?? '{}') as { lemma?: string };
    expect(['BUKU', 'JATI']).toContain(snap.lemma);

    const win = await app.request('/api/v1/petakate/guess', {
      method: 'POST',
      headers: {
        'X-Device-Id': device,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        puzzle_id: body.data!.puzzle_id,
        guess: snap.lemma,
        guess_id: ulid26('01PETAKATEGUESSPRA1'),
      }),
    });
    const winBody = (await win.json()) as {
      data: { play_status: string; solution: string | null };
    };
    expect(winBody.data.play_status).toBe('won');
    expect(winBody.data.solution).toBe(snap.lemma);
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

  it('dua device beda puzzle, device yang sama stabil', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { words, meanings, meaningTranslations } = await import(
      '@/shared/database/drizzle/schema'
    );
    const db = getTestDb();
    const extra = [
      { id: ulid26('01PETAKATEWORDRUMA'), lemma: 'RUMA', meaning: ulid26('01PETAKATEMEANRUMA'), trans: ulid26('01PETAKATETRANRUMA') },
      { id: ulid26('01PETAKATEWORDPOHO'), lemma: 'POHO', meaning: ulid26('01PETAKATEMEANPOHO'), trans: ulid26('01PETAKATETRANPOHO') },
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

    const deviceA = 'petakate-e2e-daily-user-a';
    const deviceB = 'petakate-e2e-daily-user-b';
    const first = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': deviceA },
    });
    const second = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': deviceA },
    });
    const other = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': deviceB },
    });
    const a1 = (await first.json()) as { data: { puzzle_id: string } | null };
    const a2 = (await second.json()) as { data: { puzzle_id: string } | null };
    const b = (await other.json()) as { data: { puzzle_id: string } | null };
    expect(a1.data).not.toBeNull();
    expect(a2.data?.puzzle_id).toBe(a1.data!.puzzle_id);
    expect(b.data).not.toBeNull();
    expect(b.data!.puzzle_id).not.toBe(a1.data!.puzzle_id);

    const { petakateDailyAssignments } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { eq } = await import('drizzle-orm');
    const load = async (device: string) => {
      const [row] = await db
        .select({ snapshotJson: petakateDailyAssignments.snapshotJson })
        .from(petakateDailyAssignments)
        .where(eq(petakateDailyAssignments.viewerKey, `d:${device}`))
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
      const res = await app.request('/api/v1/petakate/guess', {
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
    const wonA = await win(deviceA, snapA.puzzle_id, snapA.lemma, ulid26('01PETAKATEGUESSDAILYA'));
    const wonB = await win(deviceB, snapB.puzzle_id, snapB.lemma, ulid26('01PETAKATEGUESSDAILYB'));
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
    const { PetakateRepositoryImpl } = await import(
      '@/modules/petakate/infrastructure/petakate.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const kasar = ulid26('01PETAKATEWORDKASR');
    const seksual = ulid26('01PETAKATEWORDSEKS');
    const diskriminatif = ulid26('01PETAKATEWORDDISK');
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
        id: ulid26(`01PETAKATEMEAN${row.lemma}`),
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
        id: ulid26(`01PETAKATETRAN${row.lemma}`),
        meaningId: ulid26(`01PETAKATEMEAN${row.lemma}`),
        languageId: IDN,
        translationText: 'padanan terlarang',
      })),
    );

    const repo = new PetakateRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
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
    const { petakateHistory, petakateDailyAssignments } = await import(
      '@/shared/database/drizzle/schema'
    );
    const db = getTestDb();
    const historyBefore = await db.select({ wordId: petakateHistory.wordId }).from(petakateHistory);
    const assignBefore = await db
      .select({ viewerKey: petakateDailyAssignments.viewerKey })
      .from(petakateDailyAssignments);
    const res = await app.request('/api/v1/petakate/today');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown };
    expect(body.data).toBeNull();
    const historyAfter = await db.select({ wordId: petakateHistory.wordId }).from(petakateHistory);
    const assignAfter = await db
      .select({ viewerKey: petakateDailyAssignments.viewerKey })
      .from(petakateDailyAssignments);
    expect(historyAfter).toHaveLength(historyBefore.length);
    expect(assignAfter).toHaveLength(assignBefore.length);
  });

  it('padanan yang memuat lemma kasar jatuh ke definisi', async () => {
    const { getTestDb } = await import('@/shared/database/drizzle/test-client');
    const { appSettingsRepo, commentBlocklistRepo } = await import(
      '@/composition/container'
    );
    const { words, meanings, meaningTranslations } = await import(
      '@/shared/database/drizzle/schema'
    );
    const { PetakateRepositoryImpl } = await import(
      '@/modules/petakate/infrastructure/petakate.repository.impl'
    );
    const db = getTestDb();
    const rough = ulid26('01PETAKATEWORDKSTK');
    const clean = ulid26('01PETAKATEWORDRAPI');
    const roughMeaning = ulid26('01PETAKATEMEANKSTK');
    const cleanMeaning = ulid26('01PETAKATEMEANRAPI');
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
      id: ulid26('01PETAKATETRANRAPI'),
      meaningId: cleanMeaning,
      languageId: IDN,
      translationText: 'alat kasartok di rumah',
    });

    const repo = new PetakateRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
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
    const { PetakateRepositoryImpl } = await import(
      '@/modules/petakate/infrastructure/petakate.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const dirty = ulid26('01PETAKATEWORDKOTR');
    const meaningId = ulid26('01PETAKATEMEANKOTR');
    await db.insert(commentBlocklistWords).values({
      id: ulid26('01PETAKATEBLKFRASA'),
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
      id: ulid26('01PETAKATETRANKOTR'),
      meaningId,
      languageId: IDN,
      translationText: 'ada frasa larang di sini',
    });

    const repo = new PetakateRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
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
    const { PetakateRepositoryImpl } = await import(
      '@/modules/petakate/infrastructure/petakate.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const answer = ulid26('01PETAKATEWORDLRNG');
    const meaningId = ulid26('01PETAKATEMEANLRNG');
    await db.insert(commentBlocklistWords).values({
      id: ulid26('01PETAKATEBLKFRASL'),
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
      id: ulid26('01PETAKATETRANLRNG'),
      meaningId,
      languageId: IDN,
      translationText: 'ada frasa larang di sini',
    });

    const repo = new PetakateRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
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
    const { PetakateRepositoryImpl } = await import(
      '@/modules/petakate/infrastructure/petakate.repository.impl'
    );
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const db = getTestDb();
    const blocked = ulid26('01PETAKATEWORDZZBL');
    const meaningId = ulid26('01PETAKATEMEANZZBL');
    await db.insert(commentBlocklistWords).values({
      id: ulid26('01PETAKATEBLKZZBLK'),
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
      id: ulid26('01PETAKATETRANZZBL'),
      meaningId,
      languageId: IDN,
      translationText: 'arti yang aman',
    });

    const repo = new PetakateRepositoryImpl(db, appSettingsRepo, commentBlocklistRepo);
    const candidates = await repo.listPoolCandidates([], 1);
    expect(candidates.some((c) => c.wordId === blocked)).toBe(false);
    const picked = await repo.pickDailyCandidate(1, wibDateString(new Date()));
    expect(picked == null || picked.wordId !== blocked).toBe(true);
  });
});