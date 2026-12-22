import { describe, it, expect, beforeEach } from 'vitest';
import { config } from 'dotenv';
import { getTestDb, getTestClient } from '@/shared/database/drizzle/test-client';
import {
  categories,
  contributionReviews,
  contributions,
  examples,
  languages,
  lexicalRelations,
  meanings,
  meaningTranslations,
  meaningVoteCounts,
wordAudios,
wordCategories,
wordImages,
pronunciations,
wordVariants,
  userRoles,
  users,
  wordClasses,
  words,
  wordImportSessions,
} from '@/shared/database/drizzle/schema';
import { eq, sql } from 'drizzle-orm';
import { truncateAll } from '@/shared/database/drizzle/test-utils';
import { WordRepositoryImpl } from '../../infrastructure/word.repository.impl';
import { FtsWordSearchIndex } from '../../infrastructure/fts-word-search-index';
import { decodeLatestCursor, decodeListCursor } from '../../domain/repositories/word.repository';
import type { ResolvedInlineRelation } from '../../domain/repositories/word.repository';
import type { WordToSave } from '../../domain/repositories/word.repository';

const { parsed } = config({ path: '.env.test', quiet: true });
const hasTestDb = !!parsed?.DATABASE_URL;

// Fixture ULID - selalu 26 karakter (varchar(26))
const ulid26 = (prefix: string) => prefix.padEnd(26, '0').slice(0, 26);
const SMB = ulid26('01TESTLANGSMB');
const IDN = ulid26('01TESTLANGIDN');
const NOMINA = ulid26('01TESTWCNOMINA');
const MAKANAN = ulid26('01TESTCATMAKANAN');
const ACTOR = ulid26('01TESTACTOR');

function baseWord(overrides: Partial<WordToSave> = {}): WordToSave {
  return {
    languageId: SMB,
    lemma: 'makatn',
    meanings: [
      {
        wordClassId: NOMINA,
        definition: 'memasukkan makanan ke mulut',
        orderIndex: 1,
        translations: [
          { languageId: IDN, translationText: 'makan', translationType: 'direct' },
          { languageId: IDN, translationText: 'sudah makan', translationType: 'descriptive' },
        ],
        examples: [
          {
            sourceLanguageId: SMB,
            sourceSentence: 'Kami udah makatn tadi.',
            targetLanguageId: IDN,
            targetSentence: 'Kami sudah makan tadi.',
            sourceType: 'native_speaker',
          },
        ],
      },
    ],
    wordType: 'word',
    usageLabels: [],
    categoryIds: [MAKANAN],
    relatedWords: [],
    status: 'published',
    isVerified: false,
    ...overrides,
  };
}

// 04: satu related inline (Form B) ter-resolusi - bentuk yang sama dengan
// output resolveInlineRelations use case (inherit + override).
function inlineSynonym(
  lemma: string,
  overrides: Partial<WordToSave> = {},
  inherit: { inheritedFrom?: Record<number, number>; inheritedMeaningsCount?: number; overriddenMeaningsCount?: number } = {},
): ResolvedInlineRelation {
  return {
    relationType: 'synonym',
    inlineWord: {
      languageId: SMB,
      lemma,
      wordType: 'word',
      usageLabels: [],
      meanings: baseWord().meanings,
      categoryIds: [],
      relatedWords: [],
      status: 'published',
      isVerified: true,
      ...overrides,
    },
    inheritedFrom: inherit.inheritedFrom ?? {},
    inheritedMeaningsCount: inherit.inheritedMeaningsCount ?? 0,
    overriddenMeaningsCount: inherit.overriddenMeaningsCount ?? 0,
  };
}

describe.skipIf(!hasTestDb)('WordRepositoryImpl', () => {
const db = hasTestDb ? getTestDb() : null!;
const repo = new WordRepositoryImpl(db, hasTestDb ? new FtsWordSearchIndex(getTestClient()) : undefined);

  beforeEach(async () => {
    // urutan hapus: anak dulu (FK) - satu util untuk semua test
    await truncateAll(db);

    await db.insert(users).values({ id: ACTOR, username: 'actor1', email: 'actor@test.com', passwordHash: 'x' });
    await db.insert(languages).values([
      { id: SMB, code: 'smb', name: 'Sambas' },
      { id: IDN, code: 'id', name: 'Indonesia' },
    ]);
    await db.insert(wordClasses).values({ id: NOMINA, code: 'n', name: 'Nomina' });
    await db.insert(categories).values({ id: MAKANAN, name: 'Makanan' });
  });

  it('saveWithRelations: insert semua tabel anak dalam satu transaksi', async () => {
    const word = await repo.saveWithRelations(baseWord(), ACTOR);

    expect(word.status).toBe('published');
    expect(await db.select().from(words).where(eq(words.id, word.id))).toHaveLength(1);
    expect(await db.select().from(meanings).where(eq(meanings.wordId, word.id))).toHaveLength(1);
    const [meaning] = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    expect(await db.select().from(meaningTranslations).where(eq(meaningTranslations.meaningId, meaning.id))).toHaveLength(2);
    expect(await db.select().from(examples).where(eq(examples.meaningId, meaning.id))).toHaveLength(1);
    expect(await db.select().from(wordCategories).where(eq(wordCategories.wordId, word.id))).toHaveLength(1);
    expect(await db.select().from(contributions).where(eq(contributions.entityId, word.id))).toHaveLength(1);
    // published → tidak ada baris review
    expect(await db.select().from(contributionReviews)).toHaveLength(0);
  });

  it('saveWithRelations: makna duplikat (beda kapital / sama persis) hanya tersimpan sekali (#174)', async () => {
    const word = await repo.saveWithRelations(
      baseWord({
        meanings: [
          {
            wordClassId: NOMINA,
            definition: 'Asin',
            orderIndex: 1,
            translations: [{ languageId: IDN, translationText: 'Asin', translationType: 'direct' }],
          },
          {
            wordClassId: NOMINA,
            definition: 'asin',
            orderIndex: 2,
            translations: [{ languageId: IDN, translationText: 'asin', translationType: 'direct' }],
            examples: [
              {
                sourceLanguageId: SMB,
                sourceSentence: 'Asin bana.',
                targetLanguageId: IDN,
                targetSentence: 'Asin sekali.',
                sourceType: 'native_speaker',
              },
            ],
          },
          {
            wordClassId: NOMINA,
            definition: 'Asin',
            orderIndex: 3,
            translations: [{ languageId: IDN, translationText: 'asin', translationType: 'direct' }],
          },
        ],
      }),
      ACTOR,
    );

    const rows = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    expect(rows).toHaveLength(1);
    // Contoh dari makna duplikat tetap tersimpan, menempel ke makna bertahan.
    expect(await db.select().from(examples).where(eq(examples.meaningId, rows[0].id))).toHaveLength(1);
    const detail = await repo.findDetailById(word.id, { includeAllStatuses: true });
    expect(detail?.meanings).toHaveLength(1);
  });

  it('Section 22 approval gate: baris review HANYA dibuat saat keputusan - status antrean turunan', async () => {
    // verifikator: published + verified → tidak mengantre
    const verified = await repo.saveWithRelations(baseWord({ isVerified: true }), ACTOR);
    const [verifiedContrib] = await db
      .select()
      .from(contributions)
      .where(eq(contributions.entityId, verified.id));
    expect(verifiedContrib.status).toBe('approved');

    // kontributor login: published + belum diverifikasi → pending
    const live = await repo.saveWithRelations(baseWord({ lemma: 'makatn-cek' }), ACTOR);
    expect(live.status).toBe('published');
    expect(live.isVerified).toBe(false);
    const [liveContrib] = await db.select().from(contributions).where(eq(contributions.entityId, live.id));
    expect(liveContrib.status).toBe('pending');

    // tamu: pending_review → pending
    const pending = await repo.saveWithRelations(
      baseWord({ lemma: 'kalintiak', status: 'pending_review' }),
      ACTOR,
    );
    expect(pending.status).toBe('pending_review');
    const [pendingContrib] = await db.select().from(contributions).where(eq(contributions.entityId, pending.id));
    expect(pendingContrib.status).toBe('pending');

    // tetap: tidak ada baris review otomatis saat submit
    expect(await db.select().from(contributionReviews)).toHaveLength(0);
  });

  it('kontribusi media: add* menulis status gerbang + baris contributions turunan', async () => {
    // Induk verified supaya findDetailById publik tidak null (gate PR #98)
    const word = await repo.saveWithRelations(baseWord({ isVerified: true }), ACTOR);

    const pron = await repo.addPronunciation(
      word.id,
      { notation: 'ipa', value: '/baru/', status: 'pending_review', isVerified: false },
      ACTOR,
    );
    expect(pron.status).toBe('pending_review');
    const [pronContrib] = await db.select().from(contributions).where(eq(contributions.entityId, pron.id));
    expect(pronContrib).toMatchObject({ entityType: 'pronunciation', status: 'pending' });

    const img = await repo.addWordImage(
      word.id,
      {
        url: 'https://x.test/a.jpg',
        provider: 'github',
        providerFileId: 'pf-1',
        isPrimary: false,
        status: 'published',
        isVerified: true,
      },
      ACTOR,
    );
    const [imgContrib] = await db.select().from(contributions).where(eq(contributions.entityId, img.id));
    expect(imgContrib).toMatchObject({ entityType: 'word_image', status: 'approved' });

    const [meaning] = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    const ex = await repo.addExample(
      meaning.id,
      { sourceLanguageId: SMB, sourceSentence: 'contoh baru', status: 'pending_review', isVerified: false },
      ACTOR,
    );
    const [exContrib] = await db.select().from(contributions).where(eq(contributions.entityId, ex.id));
    expect(exContrib).toMatchObject({ entityType: 'example', status: 'pending' });

    // filter publik: anak pending TIDAK tampil di detail, tampil saat includeAllStatuses
    const publik = await repo.findDetailById(word.id);
    const contohPublik = publik?.meanings.flatMap((m) => m.examples.map((e) => e.sourceSentence)) ?? [];
    expect(publik?.pronunciations.map((p) => p.value)).not.toContain('/baru/');
    expect(contohPublik).not.toContain('contoh baru');
    expect(publik?.images.map((i) => i.url)).toContain('https://x.test/a.jpg'); // published → tampil

    const review = await repo.findDetailById(word.id, { includeAllStatuses: true });
    expect(review?.pronunciations.map((p) => p.value)).toContain('/baru/');
    const contohReview = review?.meanings.flatMap((m) => m.examples) ?? [];
    expect(contohReview.find((e) => e.sourceSentence === 'contoh baru')?.status).toBe('pending_review');
  });

  it('BUKTI ROLLBACK: FK violation di tengah → ValidationError dan TIDAK ada baris words tersisa', async () => {
    const badCategoryId = ulid26('01TESTCATNGACAK');

    await expect(
      repo.saveWithRelations(baseWord({ categoryIds: [badCategoryId] }), ACTOR),
    ).rejects.toMatchObject({ errorCode: 'VALIDATION_ERROR', statusCode: 400 });

    // inti transaksi: insert words sudah jalan duluan, tapi rollback total
    expect(await db.select().from(words)).toHaveLength(0);
    expect(await db.select().from(meanings)).toHaveLength(0);
    expect(await db.select().from(contributions)).toHaveLength(0);
  });

  it('findDuplicate case-insensitive terhadap lemma', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'makatn' }), ACTOR);
    expect(await repo.findDuplicate(SMB, 'MAKATN')).toBe(true);
    expect(await repo.findDuplicate(SMB, 'lain')).toBe(false);
  });

  // ---- 05-api-edit-kata.md: update + duplikat exclude diri ----

  it('findDuplicate excludeWordId mengabaikan kata itu sendiri (edit ≠ duplikat diri)', async () => {
    const word = await repo.saveWithRelations(baseWord({ lemma: 'makatn' }), ACTOR);
    expect(await repo.findDuplicate(SMB, 'makatn', word.id)).toBe(false); // diri sendiri
    expect(await repo.findDuplicate(SMB, 'makatn')).toBe(true); // tanpa exclude (perilaku create)
  });

  it('updateWithRelations: verified_at disimpan epoch DETIK, bukan milidetik (#47)', async () => {
    // `verifiedAt` diisi lewat `sql` mentah (COALESCE), yang MELALUI encoder
    // `mode: 'timestamp'`. Kalau `Date` ikut di-bind di sana, tersimpan
    // sebagai ms -> kolom terbaca tahun 50.000-an -> baris itu mengikat
    // permanen di puncak feed.
    const word = await repo.saveWithRelations(
      baseWord({ isVerified: false, status: 'draft' }),
      ACTOR,
    );
    expect(word.isVerified).toBe(false);

    await repo.updateWithRelations(
      word.id,
      baseWord({ lemma: 'makatn', isVerified: true, status: 'published' }),
      ACTOR,
    );

    const [row] = await db.select().from(words).where(eq(words.id, word.id));
    expect(row!.isVerified).toBe(true);
    expect(row!.verifiedAt).not.toBeNull();
    // Kalau ms, year-nya 50.000-an.
    expect(row!.verifiedAt!.getUTCFullYear()).toBeLessThan(2300);

    // Cek juga nilai mentahnya: kolom harus detik, bukan ms.
    const raw = await getTestDb().run(
      sql`SELECT verified_at AS v FROM words WHERE id = ${word.id}`,
    );
    const stored = Number((raw.rows[0] as unknown as { v: number }).v);
    expect(stored).toBeLessThan(1e10);
  });

  it('updateWithRelations: verified_at lama tidak ditimpa saat edit ulang', async () => {
    const word = await repo.saveWithRelations(
      baseWord({ isVerified: true, status: 'published' }),
      ACTOR,
    );
    const first = (await db.select().from(words).where(eq(words.id, word.id)))[0]!;
    const original = first.verifiedAt!;

    await new Promise((r) => setTimeout(r, 1100)); // lewat 1 detik
    await repo.updateWithRelations(
      word.id,
      baseWord({ lemma: 'makatn', isVerified: true, status: 'published' }),
      ACTOR,
    );

    const after = (await db.select().from(words).where(eq(words.id, word.id)))[0]!;
    expect(after.verifiedAt!.getTime()).toBe(original.getTime());
  });

  it('updateWithRelations: replace children lama → baru + baris contributions update', async () => {
    const word = await repo.saveWithRelations(baseWord(), ACTOR);
    const [oldMeaning] = await db.select().from(meanings).where(eq(meanings.wordId, word.id));

    const updated = await repo.updateWithRelations(
      word.id,
      baseWord({
        lemma: 'makatn',
        notes: 'catatan baru',
        meanings: [
          {
            wordClassId: NOMINA,
            definition: 'definisi BARU hasil edit',
            orderIndex: 1,
            translations: [
              { languageId: IDN, translationText: 'makan (edit)', translationType: 'direct' },
            ],
          },
        ],
        categoryIds: [],
      }),
      ACTOR,
    );

    expect(updated?.id).toBe(word.id);
    // children lama hilang, children baru muncul (full replace)
    const newMeanings = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    expect(newMeanings).toHaveLength(1);
    expect(newMeanings[0].id).not.toBe(oldMeaning.id);
    expect(newMeanings[0].definition).toBe('definisi BARU hasil edit');
    expect(await db.select().from(meaningTranslations).where(eq(meaningTranslations.meaningId, oldMeaning.id))).toHaveLength(0);
    expect(await db.select().from(wordCategories).where(eq(wordCategories.wordId, word.id))).toHaveLength(0);
    // jejak kontribusi update (action 'update')
    const rows = await db.select().from(contributions).where(eq(contributions.entityId, word.id));
    expect(rows.map((r) => r.action)).toContain('update');
  });

  it('updateWithRelations recordContribution=false → tidak menambah baris action=update (jalur correct)', async () => {
    const word = await repo.saveWithRelations(baseWord(), ACTOR);
    const before = await db.select().from(contributions).where(eq(contributions.entityId, word.id));

    await repo.updateWithRelations(
      word.id,
      baseWord({ notes: 'koreksi tanpa jejak update baru' }),
      ACTOR,
      undefined,
      { recordContribution: false },
    );

    const after = await db.select().from(contributions).where(eq(contributions.entityId, word.id));
    expect(after).toHaveLength(before.length);
    expect(after.map((r) => r.action)).not.toContain('update');
  });

  it('updateWithRelations tidak gagal FK saat makna sudah punya vote (0101)', async () => {
    // meaning_vote_counts memegang FK ke meanings: tanpa menghapus ringkasan
    // lebih dulu, edit kata manapun yang sudah divote maknanya gagal FK ->
    // 400 "Referensi data tidak valid". Regresi ini tidak terlihat sebelum
    // 0101 karena dulu hanya word_vote_counts (FK ke words).
    const word = await repo.saveWithRelations(baseWord(), ACTOR);
    const [meaning] = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    await db.insert(meaningVoteCounts).values({ meaningId: meaning.id, total: 3, updatedAt: new Date() });

    await repo.updateWithRelations(
      word.id,
      baseWord({ lemma: 'makatn', meanings: [{ ...baseWord().meanings[0], definition: 'definisi BARU' }] }),
      ACTOR,
    );

    // Ringkasan lama ikut hilang (maknanya diganti), tidak ada baris yatim.
    expect(await db.select().from(meaningVoteCounts)).toHaveLength(0);
  });

  it('updateWithRelations mempertahankan audio lemma dan audio contoh (id sama, example_id baru)', async () => {
    const word = await repo.saveWithRelations(baseWord(), ACTOR);
    const [meaning] = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    const [example] = await db.select().from(examples).where(eq(examples.meaningId, meaning.id));

    const lemmaAudioId = ulid26('01TESTAUDIOLEMMA');
    const exampleAudioId = ulid26('01TESTAUDIOCONTOH');
    await db.insert(wordAudios).values([
      {
        id: lemmaAudioId,
        wordId: word.id,
        provider: 'github',
        providerFileId: 'assets/audio/umum/makatn/lemma.m4a',
        url: 'https://cdn.example/lemma.m4a',
        mimeType: 'audio/mp4',
        fileSize: 1200,
        isPrimary: true,
        speakerName: 'Ani',
      },
      {
        id: exampleAudioId,
        wordId: word.id,
        exampleId: example.id,
        provider: 'github',
        providerFileId: 'assets/audio/umum/makatn/contoh.m4a',
        url: 'https://cdn.example/contoh.m4a',
        mimeType: 'audio/mp4',
        fileSize: 800,
        isPrimary: true,
      },
    ]);

    const updated = await repo.updateWithRelations(word.id, baseWord({ notes: 'tetap ada audio' }), ACTOR);
    expect(updated?.id).toBe(word.id);

    const audios = await db.select().from(wordAudios).where(eq(wordAudios.wordId, word.id));
    expect(audios.map((a) => a.id).sort()).toEqual([exampleAudioId, lemmaAudioId].sort());

    const lemma = audios.find((a) => a.id === lemmaAudioId);
    expect(lemma?.exampleId).toBeNull();
    expect(lemma?.speakerName).toBe('Ani');

    const [newMeaning] = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    const [newExample] = await db.select().from(examples).where(eq(examples.meaningId, newMeaning.id));
    expect(newExample.id).not.toBe(example.id);
    expect(audios.find((a) => a.id === exampleAudioId)?.exampleId).toBe(newExample.id);
  });

  it('updateWithRelations membuang audio contoh jika kalimatnya dihapus, audio lemma tetap', async () => {
    const word = await repo.saveWithRelations(baseWord(), ACTOR);
    const [meaning] = await db.select().from(meanings).where(eq(meanings.wordId, word.id));
    const [example] = await db.select().from(examples).where(eq(examples.meaningId, meaning.id));

    const lemmaAudioId = ulid26('01TESTAUDIOLEMMA');
    const exampleAudioId = ulid26('01TESTAUDIOCONTOH');
    await db.insert(wordAudios).values([
      {
        id: lemmaAudioId,
        wordId: word.id,
        provider: 'github',
        providerFileId: 'assets/audio/umum/makatn/lemma.m4a',
        url: 'https://cdn.example/lemma.m4a',
        mimeType: 'audio/mp4',
        fileSize: 1200,
        isPrimary: true,
      },
      {
        id: exampleAudioId,
        wordId: word.id,
        exampleId: example.id,
        provider: 'github',
        providerFileId: 'assets/audio/umum/makatn/contoh.m4a',
        url: 'https://cdn.example/contoh.m4a',
        mimeType: 'audio/mp4',
        fileSize: 800,
        isPrimary: false,
      },
    ]);

    const [keptMeaning] = baseWord().meanings;
    await repo.updateWithRelations(
      word.id,
      baseWord({ meanings: [{ ...keptMeaning, examples: [] }] }),
      ACTOR,
    );

    const audios = await db.select().from(wordAudios).where(eq(wordAudios.wordId, word.id));
    expect(audios).toHaveLength(1);
    expect(audios[0]?.id).toBe(lemmaAudioId);
    expect(audios[0]?.exampleId).toBeNull();
  });

  it('BUKTI ROLLBACK update: FK invalid di tengah → ValidationError dan data LAMA utuh', async () => {
    const word = await repo.saveWithRelations(baseWord(), ACTOR);
    const badCategoryId = ulid26('01TESTCATNGACAK');

    await expect(
      repo.updateWithRelations(
        word.id,
        baseWord({ notes: 'harusnya batal', categoryIds: [badCategoryId] }),
        ACTOR,
      ),
    ).rejects.toMatchObject({ errorCode: 'VALIDATION_ERROR', statusCode: 400 });

    // data lama TIDAK berubah: lemma/notes tetap, children lama tetap utuh
    const [row] = await db.select().from(words).where(eq(words.id, word.id));
    expect(row.notes).toBeNull();
    expect(await db.select().from(meanings).where(eq(meanings.wordId, word.id))).toHaveLength(1);
    expect(await db.select().from(wordCategories).where(eq(wordCategories.wordId, word.id))).toHaveLength(1);
  });

  it('updateWithRelations: atribusi foto stock bertahan saat form edit tidak mengirimnya', async () => {
    const image = {
      url: 'https://images.unsplash.com/photo-1',
      provider: 'unsplash',
      providerFileId: 'abc',
      isPrimary: true,
    };
    const attribution = { name: 'Ada', url: 'https://unsplash.com/@ada' };
    const word = await repo.saveWithRelations(
      baseWord({ images: [{ ...image, attribution }] }),
      ACTOR,
    );

    await repo.updateWithRelations(word.id, baseWord({ images: [image] }), ACTOR);

    const detail = await repo.findDetailById(word.id, { includeAllStatuses: true });
    expect(detail?.images[0]?.attribution).toEqual(attribution);
  });

  it('saveWithRelations + findDetailById: gambar contoh tersimpan (provider-agnostic)', async () => {
    const word = await repo.saveWithRelations(
      baseWord({
        images: [
          {
            url: 'https://ik.imagekit.io/dev/words/makan.jpg',
            provider: 'imagekit',
            providerFileId: 'file_abc123',
            altText: 'Orang sedang makan',
            isPrimary: true,
          },
        ],
      }),
      ACTOR,
    );

    const detail = await repo.findDetailById(word.id, { includeAllStatuses: true });
    expect(detail?.images).toEqual([
      {
        id: expect.any(String),
        url: 'https://ik.imagekit.io/dev/words/makan.jpg',
        provider: 'imagekit',
        providerFileId: 'file_abc123', // wajib ikut: round-trip PUT edit
        sha: null,
        altText: 'Orang sedang makan',
        isPrimary: true,
        contentWarnings: [],
        attribution: null,
        // ImageKit staging tidak auto-verified; kata induk juga belum verified
        isVerified: false,
        sourceType: null,
        sourceReference: null,
        status: 'published',
        isCorrected: false,
      },
    ]);
  });

  it('saveWithRelations: foto stock yang sama boleh dipakai di dua kata', async () => {
    const gambar = {
      url: 'https://images.pexels.com/photos/123/example.jpg',
      provider: 'pexels',
      providerFileId: 'pexels-photo-123',
      isPrimary: true,
    };
    await repo.saveWithRelations(baseWord({ lemma: 'pertama', images: [gambar] }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'kedua', images: [gambar] }), ACTOR);

    expect(await db.select().from(words)).toHaveLength(2);
    expect(await db.select().from(wordImages)).toHaveLength(2);
  });

  it('EDGE CASE: provider_file_id duplikat pada kata yang sama → ValidationError', async () => {
    const gambar = {
      url: 'https://ik.imagekit.io/dev/words/sama.jpg',
      provider: 'imagekit',
      providerFileId: 'file_dipakai_dua',
      isPrimary: true,
    };
    await expect(
      repo.saveWithRelations(
        baseWord({
          lemma: 'ganda',
          images: [gambar, { ...gambar, isPrimary: false, altText: 'kedua' }],
        }),
        ACTOR,
      ),
    ).rejects.toMatchObject({ errorCode: 'VALIDATION_ERROR', statusCode: 400 });
  });

  it('PERIBAHASA + has_component: detail frasa menampilkan komponen, detail komponen menampilkan appears_in', async () => {
    const miyang = await repo.saveWithRelations(baseWord({ lemma: 'miyang' }), ACTOR);
    const rabong = await repo.saveWithRelations(baseWord({ lemma: 'rabong' }), ACTOR);

    const pb = await repo.saveWithRelations(
      baseWord({
        lemma: 'miyang rabong',
        wordType: 'peribahasa',
        relatedWords: [
          { wordId: miyang.id, relationType: 'has_component' },
          { wordId: rabong.id, relationType: 'has_component' },
        ],
        variants: [
          {
            form: 'memakan',
            variantType: 'derivation',
            affixType: 'prefix',
            affixValue: 'me-',
            notes: 'awalan me-, /m/ menyesuaikan awal kata',
          },
        ],
      }),
      ACTOR,
    );

    // Detail peribahasa: komponen + variant ber-afiks
    // includeAll: fixture default belum is_verified (gate publik PR #98)
    const detail = await repo.findDetailById(pb.id, { includeAllStatuses: true });
    expect(detail?.wordType).toBe('peribahasa');
    expect(detail?.relatedWords).toEqual([
      { wordId: miyang.id, lemma: 'miyang', relationType: 'has_component' },
      { wordId: rabong.id, lemma: 'rabong', relationType: 'has_component' },
    ]);
    expect(detail?.variants[0]).toMatchObject({
      form: 'memakan',
      variantType: 'derivation',
      affixType: 'prefix',
      affixValue: 'me-',
    });

    // Detail komponen: muncul dalam peribahasa (invers - derived, tak disimpan)
    const detailMiyang = await repo.findDetailById(miyang.id, { includeAllStatuses: true });
    expect(detailMiyang?.appearsIn).toEqual([
      { wordId: pb.id, lemma: 'miyang rabong', relationType: 'has_component' },
    ]);

    // Search filter word_type hanya menampilkan frasa (publik = published)
    const hanyaPb = await repo.search({ q: '', wordType: 'peribahasa', limit: 10, published: true });
    expect(hanyaPb.items.map((w) => w.lemma)).toEqual(['miyang rabong']);
  });

  it('search: filter hasImage (panel admin) - bergambar / tanpa gambar', async () => {
    const gambar = {
      url: 'https://ik.imagekit.io/dev/words/bergambar.jpg',
      provider: 'imagekit',
      providerFileId: 'file_has_image_test',
      isPrimary: true,
    };
    await repo.saveWithRelations(baseWord({ lemma: 'bergambar', images: [gambar] }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'polos' }), ACTOR);
    // Gambar soft-deleted tidak dihitung sebagai bergambar
    await repo.saveWithRelations(
      baseWord({ lemma: 'hapus gambar', images: [{ ...gambar, providerFileId: 'file_dihapus', isPrimary: false }] }),
      ACTOR,
    );
    await db
      .update(wordImages)
      .set({ deletedAt: new Date() })
      .where(eq(wordImages.providerFileId, 'file_dihapus'));

    const bergambar = await repo.search({ q: '', limit: 10, hasImage: true });
    expect(bergambar.items.map((w) => w.lemma)).toEqual(['bergambar']);

    const polos = await repo.search({ q: '', limit: 10, hasImage: false });
    expect(polos.items.map((w) => w.lemma).sort()).toEqual(['hapus gambar', 'polos']);

    // omit = semua
    const semua = await repo.search({ q: '', limit: 10 });
    expect(semua.items).toHaveLength(3);
  });

  it('listAtoZ + search: multi kategori OR, media OR, grup AND', async () => {
    const flora = ulid26('01TESTCATFLORA');
    await db.insert(categories).values({ id: flora, name: 'Flora' });

    const denganSuara = await repo.saveWithRelations(
      baseWord({ lemma: 'bersuara', categoryIds: [MAKANAN] }),
      ACTOR,
    );
    await db.insert(wordAudios).values({
      id: ulid26('01TESTAUDFILTER1'),
      wordId: denganSuara.id,
      provider: 'github',
      providerFileId: 'assets/audio/filter/bersuara.m4a',
      url: 'https://cdn.example/bersuara.m4a',
      mimeType: 'audio/mp4',
      fileSize: 900,
      isPrimary: true,
      status: 'published',
    });

    const hanyaContohAudio = await repo.saveWithRelations(
      baseWord({ lemma: 'contohaja', categoryIds: [MAKANAN] }),
      ACTOR,
    );
    const [meaningContoh] = await db
      .select()
      .from(meanings)
      .where(eq(meanings.wordId, hanyaContohAudio.id));
    const [exampleContoh] = await db
      .select()
      .from(examples)
      .where(eq(examples.meaningId, meaningContoh.id));
    await db.insert(wordAudios).values({
      id: ulid26('01TESTAUDFILTER2'),
      wordId: hanyaContohAudio.id,
      exampleId: exampleContoh.id,
      provider: 'github',
      providerFileId: 'assets/audio/filter/contohaja.m4a',
      url: 'https://cdn.example/contohaja.m4a',
      mimeType: 'audio/mp4',
      fileSize: 700,
      isPrimary: true,
      status: 'published',
    });

    const floraPron = await repo.saveWithRelations(
      baseWord({ lemma: 'bunga', categoryIds: [flora] }),
      ACTOR,
    );
    await db.insert(pronunciations).values({
      id: ulid26('01TESTPRONFILT1'),
      wordId: floraPron.id,
      notation: 'ipa',
      value: '/buŋa/',
      status: 'published',
    });

    await repo.saveWithRelations(
      baseWord({
        lemma: 'fotoflora',
        categoryIds: [flora],
        images: [
          {
            url: 'https://ik.imagekit.io/dev/words/fotoflora.jpg',
            provider: 'imagekit',
            providerFileId: 'file_fotoflora',
            isPrimary: true,
          },
        ],
      }),
      ACTOR,
    );

    // Multi kategori OR
    const multi = await repo.listAtoZ({
      q: '',
      limit: 20,
      categories: [MAKANAN, flora],
    });
    expect(multi.items.map((w) => w.lemma).sort()).toEqual(
      ['bersuara', 'bunga', 'contohaja', 'fotoflora'].sort(),
    );

    // has_audio: hanya lemma audio (bukan contoh)
    const audioOnly = await repo.listAtoZ({ q: '', limit: 20, hasAudio: true });
    expect(audioOnly.items.map((w) => w.lemma)).toEqual(['bersuara']);

    // Media OR: audio atau pronunciation
    const mediaOr = await repo.search({
      q: '',
      limit: 20,
      published: true,
      hasAudio: true,
      hasPronunciation: true,
    });
    expect(mediaOr.items.map((w) => w.lemma).sort()).toEqual(['bersuara', 'bunga'].sort());

    // Kategori AND media: flora + (image OR pronunciation) → bunga + fotoflora
    const andGroup = await repo.listAtoZ({
      q: '',
      limit: 20,
      categories: [flora],
      hasImage: true,
      hasPronunciation: true,
    });
    expect(andGroup.items.map((w) => w.lemma).sort()).toEqual(['bunga', 'fotoflora'].sort());

    // categories mengalahkan category tunggal (kalau hanya flora di multi)
    const preferMulti = await repo.listAtoZ({
      q: '',
      limit: 20,
      category: MAKANAN,
      categories: [flora],
    });
    expect(preferMulti.items.map((w) => w.lemma).sort()).toEqual(
      ['bunga', 'fotoflora'].sort(),
    );
  });

  it('findDetailById: lengkap untuk published, null untuk draft', async () => {
    await db.insert(userRoles).values({ userId: ACTOR, role: 'contributor' });
    const published = await repo.saveWithRelations(
      baseWord({ lemma: 'terbit', isVerified: true }),
      ACTOR,
    );
    await repo.saveWithRelations(baseWord({ lemma: 'konsep', status: 'draft' }), ACTOR);

    const detail = await repo.findDetailById(published.id);
    expect(detail?.lemma).toBe('terbit');
    expect(detail?.meanings[0].creator).toEqual({
      username: 'actor1',
      displayName: 'actor1',
      avatarUrl: null,
      role: 'contributor',
    });
    expect(detail?.meanings[0].wordClass).toMatchObject({ id: NOMINA, code: 'n', name: 'Nomina' });
    expect(detail?.meanings[0].translations.map((t) => t.translationText)).toEqual(['makan', 'sudah makan']);
    expect(detail?.meanings[0].examples[0].targetSentence).toBe('Kami sudah makan tadi.');
    expect(detail?.categories).toEqual([{ id: MAKANAN, name: 'Makanan' }]);
    expect(detail?.wordType).toBe('word');
    expect(detail?.relatedWords).toEqual([]);
    expect(detail?.appearsIn).toEqual([]);
    expect(detail?.variants).toEqual([]);

    const draft = await db.select().from(words).where(eq(words.lemma, 'konsep'));
    expect(await repo.findDetailById(draft[0].id)).toBeNull();
  });

  it('findDetailById: import_source dari word_import_sessions; kata biasa null', async () => {
    const [session] = await db
      .insert(wordImportSessions)
      .values({
        id: ulid26('01TESTIMPSESSIO'),
        triggeredBy: ACTOR,
        attributedTo: ACTOR,
        status: 'completed',
        supportName: 'Kamus Basa Sambas',
        supportType: 'book',
        supportAddress: 'https://contoh.id/kamus',
        supportTitle: 'Entri leksikal darek',
        supportDesc: 'Halaman 45, terbit 2019',
      })
      .returning();
    const imported = await repo.saveWithRelations(
      baseWord({ lemma: 'impor', importSessionId: session.id, isVerified: true }),
      ACTOR,
    );

    const detail = await repo.findDetailById(imported.id);
    expect(detail?.importSource).toEqual({
      supportName: 'Kamus Basa Sambas',
      supportType: 'book',
      supportAddress: 'https://contoh.id/kamus',
      supportTitle: 'Entri leksikal darek',
      supportDesc: 'Halaman 45, terbit 2019',
    });

    // Sesi tanpa support_name → importSource null (tidak ada yang ditampilkan)
    const [bare] = await db
      .insert(wordImportSessions)
      .values({
        id: ulid26('01TESTIMPSESSIO2'),
        triggeredBy: ACTOR,
        attributedTo: ACTOR,
        status: 'completed',
      })
      .returning();
    const bareWord = await repo.saveWithRelations(
      baseWord({ lemma: 'impor kosong', importSessionId: bare.id, isVerified: true }),
      ACTOR,
    );
    expect((await repo.findDetailById(bareWord.id))?.importSource).toBeNull();

    // Kata biasa tanpa import_session_id
    const biasa = await repo.saveWithRelations(
      baseWord({ lemma: 'biasa', isVerified: true }),
      ACTOR,
    );
    expect((await repo.findDetailById(biasa.id))?.importSource).toBeNull();
  });

  it('search REVERSE (Indonesia→Sambas): cari kata Sambas dari terjemahannya', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'makatn' }), ACTOR); // terjemahan: 'makan', 'sudah makan'
    await repo.saveWithRelations(
      baseWord({
        lemma: 'minum',
        meanings: [
          {
            wordClassId: NOMINA,
            definition: 'menelan cairan',
            orderIndex: 1,
            translations: [{ languageId: IDN, translationText: 'minum', translationType: 'direct' }],
          },
        ],
      }),
      ACTOR,
    );

    // cari "makan" dari sisi Indonesia → dapat kata Sambas 'makatn'
    const hasil = await repo.search({ q: 'makan', searchIn: 'translation', limit: 10, published: true });
    expect(hasil.items.map((w) => w.lemma)).toEqual(['makatn']);
    expect(hasil.items[0].matchedTranslation).toBe('makan');
    expect(hasil.items[0].sense).toContain('[n] makan');
    expect(hasil.items[0].sense).toContain('[n] sudah makan');

    // filter bahasa terjemahan bekerja
    const terfilter = await repo.search({
      q: 'makan',
      searchIn: 'translation',
      translationLanguageId: IDN,
      limit: 10,
      published: true,
    });
    expect(terfilter.items).toHaveLength(1);
  });

  it('search contains: multi-kata = substring utuh (bukan OR per token)', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'paddas' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'pinaek' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'paddas aek' }), ACTOR);

    const hasil = await repo.search({ q: 'paddas aek', limit: 10, published: true });
    expect(hasil.items.map((w) => w.lemma)).toEqual(['paddas aek']);
  });

  it('search tokens_any: multi-kata OR per term (lemma, variasi, terjemahan)', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'paddas' }), ACTOR);
    const pinaek = await repo.saveWithRelations(baseWord({ lemma: 'pinaek' }), ACTOR);
    // "pinaek" cocok lewat variasi "aek" - kata dalam DB tanpa match lemma langsung
    await db.insert(wordVariants).values({ wordId: pinaek.id, form: 'aek' });
    // terjemahan "nasi" di kata lain
    await repo.saveWithRelations(
      baseWord({
        lemma: 'nasi',
        meanings: [{ wordClassId: NOMINA, definition: 'nasi', orderIndex: 1, translations: [{ languageId: IDN, translationText: 'nasi', translationType: 'direct' }] }],
      }),
      ACTOR,
    );

    const hasil = await repo.search({
      q: 'paddas aek',
      qMatch: 'tokens_any',
      limit: 10,
      published: true,
    });
    expect(hasil.items.map((w) => w.lemma).sort()).toEqual(['paddas', 'pinaek']);

    const reverse = await repo.search({
      q: 'nasi minum',
      qMatch: 'tokens_any',
      searchIn: 'translation',
      limit: 10,
      published: true,
    });
    expect(reverse.items.map((w) => w.lemma)).toEqual(['nasi']);
  });

  it('search FTS: ranking bm25 - frasa penuh di atas kecocokan sebagian', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'paddas aek' }), ACTOR); // match 2 term
    await repo.saveWithRelations(baseWord({ lemma: 'paddas' }), ACTOR); // match 1 term
    await repo.saveWithRelations(baseWord({ lemma: 'aek' }), ACTOR); // match 1 term

    const hasil = await repo.search({
      q: 'paddas aek',
      qMatch: 'tokens_any',
      limit: 10,
      published: true,
    });
    expect(hasil.items.map((w) => w.lemma)).toContain('paddas aek');
    expect(hasil.items[0].lemma).toBe('paddas aek');
    expect(hasil.items).toHaveLength(3);
    const hal1 = await repo.search({
      q: 'paddas aek',
      qMatch: 'tokens_any',
      limit: 1,
      published: true,
    });
    expect(hal1.hasMore).toBe(true);
    expect(hal1.nextCursor).toMatch(/^o:\d+$/);
    const hal2 = await repo.search({
      q: 'paddas aek',
      qMatch: 'tokens_any',
      limit: 5,
      cursor: hal1.nextCursor!,
      published: true,
    });
    expect(hal2.items.map((w) => w.lemma)).not.toContain('paddas aek');
    expect(hal2.items).toHaveLength(2);
    expect(hal2.hasMore).toBe(false);
  });

  it('search FTS: 0 hit tidak fallback LIKE full-scan (api#142 #5)', async () => {
    // Index palsu selalu kosong; lemma di DB cocok LIKE. Tanpa fix #5,
    // search jatuh ke LIKE dan menemukan kata.
    await repo.saveWithRelations(baseWord({ lemma: 'unikftsmisszzz' }), ACTOR);
    const emptyIndex = {
      search: async () => [] as { wordId: string; rank: number }[],
    };
    const repoFtsEmpty = new WordRepositoryImpl(db, emptyIndex);
    const hasil = await repoFtsEmpty.search({
      q: 'unikftsmisszzz',
      limit: 10,
      published: true,
    });
    expect(hasil.items).toEqual([]);
    expect(hasil.hasMore).toBe(false);
    expect(hasil.nextCursor).toBeNull();
  });

  it('EDGE CASE: kata DRAFT tidak muncul di search publik (lemma maupun reverse)', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'publik1' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'draft1', status: 'draft' }), ACTOR);

    // lemma search: hanya publik1
    const hasil = await repo.search({ q: '', limit: 10, published: true });
    expect(hasil.items.map((w) => w.lemma)).toEqual(['publik1']);

    // reverse search: draft1 punya terjemahan 'makan' tapi tidak boleh muncul
    const reverse = await repo.search({ q: 'makan', searchIn: 'translation', limit: 10, published: true });
    expect(reverse.items.map((w) => w.lemma)).toEqual(['publik1']);

    // admin filter: tidak tayang → hanya draft
    const unpub = await repo.search({ q: '', limit: 10, published: false });
    expect(unpub.items.map((w) => w.lemma)).toEqual(['draft1']);

    // admin semua status
    const all = await repo.search({ q: '', limit: 10 });
    expect(all.items.map((w) => w.lemma).sort()).toEqual(['draft1', 'publik1']);
  });

  it('search: ilike + cursor-based pagination (Section 13)', async () => {
    // Sequential: SQLite single-writer - Promise.all dua transaksi tulis = SQLITE_BUSY
    const w1 = await repo.saveWithRelations(baseWord({ lemma: 'makatn' }), ACTOR);
    const w2 = await repo.saveWithRelations(baseWord({ lemma: 'makanan' }), ACTOR);

    const hal1 = await repo.search({ q: 'maka', limit: 1, published: true });
    expect(hal1.items).toHaveLength(1);
    expect(hal1.items[0].languageCode).toBe('smb');
    expect(hal1.hasMore).toBe(true);
    // Cursor opaque: FTS path = "o:<offset>", fallback LIKE = word id.
    expect(hal1.nextCursor).toMatch(/^(o:\d+|[0-9A-Z]{26})$/);

    const hal2 = await repo.search({ q: 'maka', limit: 1, cursor: hal1.nextCursor!, published: true });
    expect(hal2.items).toHaveLength(1);
    expect(hal2.items[0].id).not.toBe(hal1.items[0].id);
    expect(new Set([hal1.items[0].id, hal2.items[0].id])).toEqual(new Set([w1.id, w2.id]));
    expect(hal2.hasMore).toBe(false);
    expect(hal2.nextCursor).toBeNull();

    const hal3 = await repo.search({ q: 'maka', limit: 10, published: true });
    expect(hal3.items).toHaveLength(2);
    expect(hal3.hasMore).toBe(false);
    expect(hal3.nextCursor).toBeNull();
  });

  it('findMissingReferences mendeteksi id yang tidak ada', async () => {
    const missing = await repo.findMissingReferences({
      languageId: ulid26('01TESTLANGNGACAK'),
      dialectId: undefined,
      wordClassIds: [NOMINA, ulid26('01TESTWCNGACAK')],
      languageIds: [IDN],
      categoryIds: [MAKANAN],
      relatedWordIds: [ulid26('01TESTWORDNGACAK')],
      variantDialectIds: [],
      inline: { wordClassIds: [], languageIds: [], categoryIds: [], variantDialectIds: [] },
    });
    expect(missing.languageId).toBe(true);
    expect(missing.wordClasses).toEqual([ulid26('01TESTWCNGACAK')]);
    expect(missing.words).toEqual([ulid26('01TESTWORDNGACAK')]);
    expect(missing.categories).toEqual([]);
  });

  it('listWordClasses mengembalikan hierarki', async () => {
    const items = await repo.listWordClasses();
    expect(items[0]).toMatchObject({ code: 'n', name: 'Nomina', parentId: null });
  });

  it('04: saveWithInlineRelations - SATU transaksi: induk + kata inline + relasi + contributions', async () => {
    const result = await repo.saveWithInlineRelations(baseWord(), ACTOR, [
      inlineSynonym('ngamakn'),
      inlineSynonym('badikn'),
    ]);

    // kata induk + 2 inline tersimpan
    expect(await db.select().from(words)).toHaveLength(3);
    expect(result.inlineCreatedWords).toHaveLength(2);
    expect(result.inlineCreatedWords.map((i) => i.lemma)).toEqual(['ngamakn', 'badikn']);

    const [parentRow] = await db.select().from(words).where(eq(words.id, result.word.id));
    expect(parentRow.status).toBe('published');

    // relasi source=induk → target=masing-masing inline
    const rels = await db.select().from(lexicalRelations);
    expect(rels).toHaveLength(2);
    expect(new Set(rels.map((r) => r.sourceWordId))).toEqual(new Set([result.word.id]));
    expect(new Set(rels.map((r) => r.targetWordId))).toEqual(
      new Set(result.inlineCreatedWords.map((i) => i.id)),
    );
    expect(rels.every((r) => r.relationType === 'synonym')).toBe(true);

    // contributions SATU per entitas (induk + 2 inline) - semua 'create'
    const contribs = await db.select().from(contributions);
    expect(contribs).toHaveLength(3);
    expect(new Set(contribs.map((c) => c.entityId))).toEqual(
      new Set([result.word.id, ...result.inlineCreatedWords.map((i) => i.id)]),
    );
    expect(contribs.every((c) => c.action === 'create' && c.entityType === 'word')).toBe(true);
  });

  it('04: provenance - makna inline berisi inherited_from_meaning_id yang mengarah ke makna induk', async () => {
    // induk 2 makna, inline menyalin 2 makna (inheritedFrom 0→0 dan 1→1)
    const duaMakna = [
      {
        wordClassId: NOMINA,
        definition: 'makna satu',
        orderIndex: 1,
        translations: [{ languageId: IDN, translationText: 'satu', translationType: 'direct' }],
      },
      {
        wordClassId: NOMINA,
        definition: 'makna dua',
        orderIndex: 2,
        translations: [{ languageId: IDN, translationText: 'dua', translationType: 'direct' }],
      },
    ];
    const result = await repo.saveWithInlineRelations(
      baseWord({ lemma: 'induk42', meanings: duaMakna }),
      ACTOR,
      [
        {
          relationType: 'synonym',
          inlineWord: {
            languageId: SMB,
            lemma: 'ngamakn',
            wordType: 'word',
            usageLabels: [],
            meanings: duaMakna,
            categoryIds: [],
            relatedWords: [],
            status: 'published',
            isVerified: true,
          },
          inheritedFrom: { 0: 0, 1: 1 },
          inheritedMeaningsCount: 2,
          overriddenMeaningsCount: 0,
        },
      ],
    );

    const [parentMeaning1, parentMeaning2] = await db
      .select({ id: meanings.id })
      .from(meanings)
      .where(eq(meanings.wordId, result.word.id))
      .orderBy(meanings.orderIndex);

    const inlineMeanings = await db
      .select()
      .from(meanings)
      .where(eq(meanings.wordId, result.inlineCreatedWords[0].id))
      .orderBy(meanings.orderIndex);
    expect(inlineMeanings).toHaveLength(2);
    expect(inlineMeanings[0].inheritedFromMeaningId).toBe(parentMeaning1.id);
    expect(inlineMeanings[1].inheritedFromMeaningId).toBe(parentMeaning2.id);
    // makna inline membawa definisi salinan induk
    expect(inlineMeanings[0].definition).toBe('makna satu');
    expect(inlineMeanings[0].wordClassId).toBe(NOMINA);
  });

  it('04: rollback - kata inline kedua pakai word_class FK palsu', async () => {
    await expect(
      repo.saveWithInlineRelations(baseWord({ lemma: 'induk' }), ACTOR, [
        inlineSynonym('ngamakn'),
        inlineSynonym('badikn', {
          meanings: [
            {
              wordClassId: ulid26('01TESTWCNGACAK'), // FK tidak ada → 23503
              definition: 'x',
              orderIndex: 1,
              translations: [{ languageId: IDN, translationText: 'y', translationType: 'direct' }],
            },
          ],
        }),
      ]),
    ).rejects.toBeTruthy();

    // rollback total: TIDAK ada kata (induk pun), tidak ada meanings/relasi/contribs
    expect(await db.select().from(words)).toHaveLength(0);
    expect(await db.select().from(meanings)).toHaveLength(0);
    expect(await db.select().from(lexicalRelations)).toHaveLength(0);
    expect(await db.select().from(contributions)).toHaveLength(0);
  });

  it('04: findDetailById - makna inline memuat provenance; inline pending_review belumlah related_words induk', async () => {
    const result = await repo.saveWithInlineRelations(
      baseWord({ lemma: 'induk4', isVerified: true }),
      ACTOR,
      [
        inlineSynonym(
          'inlinepublik',
          { isVerified: true },
          { inheritedFrom: { 0: 0 }, inheritedMeaningsCount: 1, overriddenMeaningsCount: 0 },
        ),
        // contributor-style: pending_review - TIDAK tayang
        inlineSynonym('inlinepending', { status: 'pending_review', isVerified: false }),
      ],
    );

    const detail = await repo.findDetailById(result.word.id);
    expect(detail).not.toBeNull();
    // hanya synonym publik yang tampil sebagai related_words (relasi filter published)
    expect(detail!.relatedWords.map((r) => r.lemma)).toEqual(['inlinepublik']);

    // detail kata inline (publik): makna memuat provenance ke makna induk
    const inlineDetail = await repo.findDetailById(result.inlineCreatedWords[0].id);
    expect(inlineDetail).not.toBeNull();
    expect(inlineDetail!.meanings[0].inheritedFromMeaningId).toBeTypeOf('string');

    // kata inline pending_review: tidak tampil lewat detail publik (404), tapi
    // tampil lewat includeAllStatuses (layar review) dengan provenance null
    const pendingDetail = await repo.findDetailById(result.inlineCreatedWords[1].id);
    expect(pendingDetail).toBeNull();
    const pendingReview = await repo.findDetailById(result.inlineCreatedWords[1].id, { includeAllStatuses: true });
    expect(pendingReview).not.toBeNull();
    expect(pendingReview!.meanings[0].inheritedFromMeaningId).toBeNull();
  });

  // ---- 18-api-list-words.md: listAtoZ (browsing A-Z, keyset komposit) ----

  it('listAtoZ: urut (lemma, id) ASC, hanya published, keyset lintas halaman tanpa duplikat', async () => {
    const budu = await repo.saveWithRelations(baseWord({ lemma: 'budu' }), ACTOR);
    const apam1 = await repo.saveWithRelations(baseWord({ lemma: 'apam' }), ACTOR);
    const apam2 = await repo.saveWithRelations(baseWord({ lemma: 'apam' }), ACTOR); // lemma kembar
    await repo.saveWithRelations(baseWord({ lemma: 'zeta', status: 'draft' }), ACTOR); // tidak tayang

    const p1 = await repo.listAtoZ({ q: '', limit: 2 });
    expect(p1.items.map((w) => w.lemma)).toEqual(['apam', 'apam']);
    // tie-breaker id: kembar urut id ASC (string compare = urutan b-tree)
    expect(p1.items[0]!.id < p1.items[1]!.id).toBe(true);
    expect(p1.hasMore).toBe(true);
    expect(p1.nextCursor).not.toBeNull();
    // cursor decode → pasangan (lemma, id) item terakhir halaman
    expect(decodeListCursor(p1.nextCursor!)).toEqual({
      lemma: 'apam',
      id: p1.items[1]!.id,
    });

    const p2 = await repo.listAtoZ({ q: '', limit: 2, cursor: decodeListCursor(p1.nextCursor!) });
    expect(p2.items.map((w) => w.id)).toEqual([budu.id]); // draft zeta tidak ikut
    expect(p2.hasMore).toBe(false);
    expect(p2.nextCursor).toBeNull();

    // gabungan = A-Z penuh, tiap kata tepat sekali (apam kembar keduanya)
    expect([...p1.items, ...p2.items].map((w) => w.id).sort()).toEqual(
      [apam1.id, apam2.id, budu.id].sort(),
    );
  });

  it('listAtoZ: urut lower(lemma) case-insensitive (bukan collation C mentah)', async () => {
    // saveWithRelations melipat lemma. Baris ini disisipkan langsung supaya
    // huruf kapital tetap di DB. Collation "C" pada lemma mentah: "Zebra" < "apam".
    // Sort A-Z kamus harus: apam → Zebra (via lower()).
    await db.insert(words).values({
      id: ulid26('01TESTZEBRA'),
      languageId: SMB,
      lemma: 'Zebra',
      status: 'published',
      usageLabels: [],
      createdBy: ACTOR,
    });
    await repo.saveWithRelations(baseWord({ lemma: 'apam' }), ACTOR);

    const page = await repo.listAtoZ({ q: '', limit: 10 });
    expect(page.items.map((w) => w.lemma)).toEqual(['apam', 'Zebra']);
  });

  it('listAtoZ: q ILIKE case-insensitive memfilter + karakter LIKE di-escape', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'makatn' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'miyang' }), ACTOR);

    const hit = await repo.listAtoZ({ q: 'MAK', limit: 10 });
    expect(hit.items.map((w) => w.lemma)).toEqual(['makatn']);
    expect(hit.items[0]!.languageCode).toBe('smb');

    // q = '%' TIDAK boleh match semua (escapeLike)
    const escaped = await repo.listAtoZ({ q: '%', limit: 10 });
    expect(escaped.items).toHaveLength(0);
  });

  it('listAtoZ: word_type memfilter', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'kiasan', wordType: 'peribahasa' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'biasa' }), ACTOR);

    const tipe = await repo.listAtoZ({ q: '', limit: 10, wordType: 'peribahasa' });
    expect(tipe.items.map((w) => w.lemma)).toEqual(['kiasan']);
  });

  it('listAtoZ: browse tanpa q menyembunyikan kasar/diskriminatif; q manual tetap menemukan', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'aman', usageLabels: ['informal'] }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'kasarx', usageLabels: ['kasar'] }), ACTOR);
    await repo.saveWithRelations(
      baseWord({ lemma: 'diskrx', usageLabels: ['diskriminatif'] }),
      ACTOR,
    );
    await repo.saveWithRelations(baseWord({ lemma: 'tabux', usageLabels: ['tabu'] }), ACTOR);

    const browse = await repo.listAtoZ({ q: '', limit: 20 });
    const browseLemmas = browse.items.map((w) => w.lemma);
    expect(browseLemmas).toContain('aman');
    expect(browseLemmas).toContain('tabux'); // tabu tetap di A-Z (bukan browse-excluded)
    expect(browseLemmas).not.toContain('kasarx');
    expect(browseLemmas).not.toContain('diskrx');

    const byKasar = await repo.listAtoZ({ q: 'kasarx', limit: 10 });
    expect(byKasar.items.map((w) => w.lemma)).toEqual(['kasarx']);

    const byDiskr = await repo.listAtoZ({ q: 'diskr', limit: 10 });
    expect(byDiskr.items.map((w) => w.lemma)).toEqual(['diskrx']);
  });

  it('listAtoZ: letter = prefix lemma (bukan contains seperti q)', async () => {
    await repo.saveWithRelations(baseWord({ lemma: 'dalam' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'budak' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'madam' }), ACTOR);

    const byLetter = await repo.listAtoZ({ q: '', letter: 'D', limit: 20 });
    expect(byLetter.items.map((w) => w.lemma)).toEqual(['dalam']);

    const byContains = await repo.listAtoZ({ q: 'd', limit: 20 });
    const lemmas = byContains.items.map((w) => w.lemma);
    expect(lemmas).toContain('dalam');
    expect(lemmas).toContain('budak');
    expect(lemmas).toContain('madam');
  });

  it('listAtoZ: isVerified menyaring, dan updatedAt ikut item', async () => {
    const tayang = await repo.saveWithRelations(baseWord({ lemma: 'tayang', isVerified: true }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'drafseo', isVerified: false }), ACTOR);

    const only = await repo.listAtoZ({ q: '', limit: 20, isVerified: true });
    expect(only.items.map((w) => w.lemma)).toEqual(['tayang']);
    expect(only.items[0]!.id).toBe(tayang.id);
    expect(only.items[0]!.updatedAt === null || only.items[0]!.updatedAt instanceof Date).toBe(true);

    const all = await repo.listAtoZ({ q: '', limit: 20 });
    expect(all.items.map((w) => w.lemma).sort()).toEqual(['drafseo', 'tayang']);
  });

  describe('trustedOnly: kata bermakna campuran (mobile#596)', () => {
    const meaningOf = (text: string, orderIndex: number) => ({
      wordClassId: NOMINA,
      definition: '-',
      isHaveDefinition: false,
      orderIndex,
      translations: [
        { languageId: IDN, translationText: text, translationType: 'direct' as const },
      ],
    });

    async function seedMixed() {
      const campuran = await repo.saveWithRelations(
        baseWord({
          lemma: 'kemponan',
          meanings: [meaningOf('celaka kerena', 1), meaningOf('celaka karena', 2)],
        }),
        ACTOR,
      );
      const menunggu = await repo.saveWithRelations(
        baseWord({ lemma: 'kemponan baru', meanings: [meaningOf('celaka menunggu', 1)] }),
        ACTOR,
      );
      const rows = await db
        .select({ id: meanings.id })
        .from(meanings)
        .where(eq(meanings.wordId, campuran.id))
        .orderBy(meanings.orderIndex);
      await repo.setMeaningVerified(rows[1]!.id, {
        isVerified: true,
        verifiedBy: ACTOR,
        verifiedAt: new Date(),
      });
      const [word] = await db.select().from(words).where(eq(words.id, campuran.id));
      expect(word!.isVerified).toBe(false);
      return { campuran, menunggu };
    }

    it('listAtoZ: muncul, gloss hanya makna terverifikasi, kata menunggu tidak ikut', async () => {
      const { campuran } = await seedMixed();
      const page = await repo.listAtoZ({ q: 'kemponan', limit: 10, trustedOnly: true });
      expect(page.items.map((w) => w.id)).toEqual([campuran.id]);
      expect(page.items[0]!.sense).toBe('[n] celaka karena');
      expect(page.items[0]!.isVerified).toBe(false);
    });

    it('search lemma: jalur FTS dan LIKE sama-sama menemukan', async () => {
      const { campuran } = await seedMixed();
      const likeRepo = new WordRepositoryImpl(db);
      for (const r of [repo, likeRepo]) {
        const page = await r.search({
          q: 'kemponan',
          limit: 10,
          published: true,
          trustedOnly: true,
        });
        expect(page.items.map((w) => w.id)).toEqual([campuran.id]);
        expect(page.items[0]!.sense).toBe('[n] celaka karena');
      }
    });

    it('search translation: hanya cocok ke makna terverifikasi', async () => {
      const { campuran } = await seedMixed();
      const cari = (q: string) =>
        repo.search({ q, limit: 10, published: true, trustedOnly: true, searchIn: 'translation' });
      expect((await cari('celaka karena')).items.map((w) => w.id)).toEqual([campuran.id]);
      expect((await cari('celaka kerena')).items).toEqual([]);
      expect((await cari('celaka menunggu')).items).toEqual([]);
    });

    it('tanpa trustedOnly (verifikator): semua kata dan semua makna tetap terlihat', async () => {
      await seedMixed();
      const page = await repo.listAtoZ({
        q: 'kemponan',
        limit: 10,
        statuses: ['published', 'pending_review'],
      });
      expect(page.items.map((w) => w.lemma)).toEqual(['kemponan', 'kemponan baru']);
      expect(page.items[0]!.sense).toBe('[n] celaka kerena,[n] celaka karena');
    });
  });

  it('listAtoZ: sense = [kode] terjemahan dipisah koma lintas makna', async () => {
    const VERBA = ulid26('01TESTWCVERBA');
    await db.insert(wordClasses).values({ id: VERBA, code: 'v', name: 'Verba' });

    await repo.saveWithRelations(
      baseWord({
        lemma: 'makatn',
        meanings: [
          {
            wordClassId: NOMINA,
            definition: '-',
            isHaveDefinition: false,
            orderIndex: 1,
            translations: [
              { languageId: IDN, translationText: 'makan', translationType: 'direct' },
            ],
          },
          {
            wordClassId: VERBA,
            definition: '-',
            isHaveDefinition: false,
            orderIndex: 2,
            translations: [
              { languageId: IDN, translationText: 'santap', translationType: 'direct' },
            ],
          },
        ],
      }),
      ACTOR,
    );
    // Placeholder "-" tidak ikut gloss.
    await repo.saveWithRelations(
      baseWord({
        lemma: 'polos',
        meanings: [
          {
            wordClassId: NOMINA,
            definition: '-',
            isHaveDefinition: false,
            orderIndex: 1,
            translations: [
              { languageId: IDN, translationText: '-', translationType: 'direct' },
            ],
          },
        ],
      }),
      ACTOR,
    );

    const page = await repo.listAtoZ({ q: '', limit: 10 });
    const byLemma = new Map(page.items.map((w) => [w.lemma, w]));
    expect(byLemma.get('makatn')?.sense).toBe('[n] makan,[v] santap');
    expect(byLemma.get('polos')?.sense).toBeNull();
  });

  it('listLatest: urut persetujuan DESC, keyset tanpa duplikat, pending tidak ikut, sense terisi', async () => {
    const lama = await repo.saveWithRelations(baseWord({ lemma: 'lama' }), ACTOR);
    const tengah = await repo.saveWithRelations(baseWord({ lemma: 'tengah' }), ACTOR);
    const baru = await repo.saveWithRelations(baseWord({ lemma: 'baru' }), ACTOR);
    await repo.saveWithRelations(baseWord({ lemma: 'antre', status: 'pending_review' }), ACTOR);

    await repo.setVerified(lama.id, {
      isVerified: true,
      verifiedBy: ACTOR,
      verifiedAt: new Date('2020-01-01T00:00:00.000Z'),
    });
    await repo.setVerified(tengah.id, {
      isVerified: true,
      verifiedBy: ACTOR,
      verifiedAt: new Date('2021-06-01T00:00:00.000Z'),
    });
    await repo.setVerified(baru.id, {
      isVerified: true,
      verifiedBy: ACTOR,
      verifiedAt: new Date('2022-03-01T00:00:00.000Z'),
    });

    const p1 = await repo.listLatest({ limit: 2 });
    expect(p1.items.map((w) => w.lemma)).toEqual(['baru', 'tengah']);
    expect(p1.items[0]!.sense).toBe('memasukkan makanan ke mulut');
    expect(p1.hasMore).toBe(true);
    expect(decodeLatestCursor(p1.nextCursor!)).toEqual({
      approvedAt: p1.items[1]!.approvedAt,
      id: p1.items[1]!.id,
    });

    const p2 = await repo.listLatest({
      limit: 2,
      cursor: decodeLatestCursor(p1.nextCursor!),
    });
    expect(p2.items.map((w) => w.lemma)).toEqual(['lama']);
    expect(p2.hasMore).toBe(false);
    expect(p2.nextCursor).toBeNull();
    expect([...p1.items, ...p2.items].map((w) => w.id).sort()).toEqual(
      [baru.id, tengah.id, lama.id].sort(),
    );
  });

  it('listLatest: waktu persetujuan sama dipecah id DESC', async () => {
    const first = await repo.saveWithRelations(baseWord({ lemma: 'satu' }), ACTOR);
    const second = await repo.saveWithRelations(baseWord({ lemma: 'dua' }), ACTOR);
    const at = new Date('2024-01-01T00:00:00.000Z');
    await repo.setVerified(first.id, { isVerified: true, verifiedBy: ACTOR, verifiedAt: at });
    await repo.setVerified(second.id, { isVerified: true, verifiedBy: ACTOR, verifiedAt: at });

    const higher = first.id > second.id ? first : second;
    const lower = higher.id === first.id ? second : first;
    const page = await repo.listLatest({ limit: 10 });
    expect(page.items.map((w) => w.id)).toEqual([higher.id, lower.id]);
  });

  it('listLatest: definisi kosong jatuh ke terjemahan; verified_at null tetap tayang', async () => {
    // Gate publik: wajib is_verified; verified_at boleh null → COALESCE ke created_at
    const plain = await repo.saveWithRelations(baseWord({ lemma: 'polos', isVerified: true }), ACTOR);
    await repo.saveWithRelations(
      baseWord({
        lemma: 'tanpadef',
        isVerified: true,
        meanings: [
          {
            wordClassId: NOMINA,
            definition: '-',
            isHaveDefinition: false,
            orderIndex: 1,
            translations: [{ languageId: IDN, translationText: 'makan', translationType: 'direct' }],
          },
        ],
      }),
      ACTOR,
    );

    const page = await repo.listLatest({ limit: 10 });
    const byLemma = new Map(page.items.map((w) => [w.lemma, w]));
    expect(byLemma.get('tanpadef')?.sense).toBe('makan');
    expect(byLemma.get('polos')?.sense).toBe('memasukkan makanan ke mulut');
    expect(byLemma.get('polos')?.approvedAt.getTime()).toBe(plain.createdAt.getTime());
  });

  it('listLatest: kata dengan label kasar/tabu/seksual/diskriminatif tidak ikut', async () => {
    await repo.saveWithRelations(
      baseWord({ lemma: 'aman', usageLabels: ['informal'], isVerified: true }),
      ACTOR,
    );
    await repo.saveWithRelations(
      baseWord({ lemma: 'kasarx', usageLabels: ['kasar'], isVerified: true }),
      ACTOR,
    );
    await repo.saveWithRelations(
      baseWord({ lemma: 'tabux', usageLabels: ['tabu'], isVerified: true }),
      ACTOR,
    );
    await repo.saveWithRelations(
      baseWord({ lemma: 'seksx', usageLabels: ['seksual'], isVerified: true }),
      ACTOR,
    );
    await repo.saveWithRelations(
      baseWord({ lemma: 'diskrx', usageLabels: ['diskriminatif'], isVerified: true }),
      ACTOR,
    );

    const page = await repo.listLatest({ limit: 20 });
    const lemmas = page.items.map((w) => w.lemma);
    expect(lemmas).toContain('aman');
    expect(lemmas).not.toContain('kasarx');
    expect(lemmas).not.toContain('tabux');
    expect(lemmas).not.toContain('seksx');
    expect(lemmas).not.toContain('diskrx');
  });
});
