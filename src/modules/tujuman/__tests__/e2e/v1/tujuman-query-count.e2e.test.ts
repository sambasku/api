import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { config } from 'dotenv';
import type { Client, InStatement } from '@libsql/client';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;
if (parsed?.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;

const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const PUZZLE_ID = ulid26('01PETAKATEQCPuzzle01');
const WORD_ID = ulid26('01PETAKATEQCWordBUKU');
const LANG_ID = ulid26('01PETAKATEQCLang');

/**
 * Budget hot path GET /today saat puzzle harian SUDAH di-seed
 * (app_settings petakate:YYYY-MM-DD ada). Cold path (pilih pool) di luar
 * assert ini - itu >3 query dan hanya sekali per hari.
 */
describe.skipIf(!hasTestDb)('Petakate query budget', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: any;
  let queryCount = 0;
  let client: Client;
  let realExecute: Client['execute'];

  beforeAll(async () => {
    const { getTestDb, getTestClient } = await import(
      '@/shared/database/drizzle/test-client'
    );
    const { appSettings, petakateDailyAssignments, languages, words } =
      await import('@/shared/database/drizzle/schema');
    const { wibDateString } = await import(
      '@/modules/word/application/use-cases/get-word-of-day.use-case'
    );
    const { petakateDailySettingKey, petakatePuzzleSettingKey } = await import(
      '@/modules/petakate/domain/petakate-puzzle'
    );

    await getTestClient().executeMultiple(`
      CREATE TABLE IF NOT EXISTS petakate_history (
        word_id text PRIMARY KEY NOT NULL,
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
        play_id text NOT NULL,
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

    const date = wibDateString(new Date());
    const snapshot = {
      puzzle_id: PUZZLE_ID,
      word_id: WORD_ID,
      lemma: 'BUKU',
      letter_count: 4,
      clue: 'tempat menyimpan tulisan',
      clue_kind: 'translation',
      date,
      mode: 'daily',
    };
    const body = JSON.stringify(snapshot);
    const db = getTestDb();
    // Upsert seed: CI bersih tidak boleh jatuh ke cold-path pool.
    await db
      .insert(appSettings)
      .values([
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
      ])
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: body, updatedAt: new Date() },
      });
    // FK petakate_daily_assignments.word_id -> words.id (tabel migrasi di CI).
    await db
      .insert(languages)
      .values({ id: LANG_ID, code: 'qcpetakate', name: 'Petakate QC' })
      .onConflictDoNothing();
    await db
      .insert(words)
      .values({
        id: WORD_ID,
        languageId: LANG_ID,
        lemma: 'BUKU',
        status: 'published',
        isVerified: true,
        verifiedAt: new Date(),
        wordType: 'word',
        lemmaAllowsComma: false,
      })
      .onConflictDoNothing();
    await db
      .insert(petakateDailyAssignments)
      .values({
        viewerKey: 'd:petakate-qc-device-001',
        dailyDate: date,
        puzzleId: PUZZLE_ID,
        wordId: WORD_ID,
        round: 1,
        snapshotJson: body,
      })
      .onConflictDoUpdate({
        target: [
          petakateDailyAssignments.viewerKey,
          petakateDailyAssignments.dailyDate,
        ],
        set: { snapshotJson: body, puzzleId: PUZZLE_ID, wordId: WORD_ID },
      });

    const appModule = await import('@/app');
    app = appModule.app;
    const dbModule = await import('@/shared/database/drizzle/client');
    client = dbModule.client;
    realExecute = client.execute.bind(client);
  });

  beforeEach(() => {
    queryCount = 0;
    client.execute = (async (stmt: InStatement) => {
      queryCount += 1;
      return realExecute(stmt);
    }) as Client['execute'];
  });

  afterEach(() => {
    client.execute = realExecute;
  });

  it('GET today seeded ≤3 subrequest', async () => {
    const res = await app.request('/api/v1/petakate/today', {
      headers: { 'X-Device-Id': 'petakate-qc-device-001' },
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: { puzzle_id: string } | null;
    };
    expect(json.data?.puzzle_id).toBe(PUZZLE_ID);
    // Hot path: assignment + findPlay (+ buffer).
    expect(queryCount).toBeLessThanOrEqual(3);
  });
});
