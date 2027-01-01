import { describe, expect, it, vi } from 'vitest';
import { AnswerJinyeAskUseCase } from '../../application/use-cases/answer-jinye-ask.use-case';
import { ValidationError } from '@/shared/errors/app-error';

const JINYE = '01JDJINYE00000000000000001';
const USER = '01JDUSER000000000000000001';
const WORD = '01JDWORD000000000000000001';
const MEANING = '01JDMEANING00000000000001';

function harness(lookupOverrides: Record<string, unknown> = {}) {
  const lookup = {
    findLanguageIdByCode: vi.fn(async (code: string) =>
      code === 'SBS' ? 'lang-sbs' : 'lang-id',
    ),
    findActiveByLemma: vi.fn(async () => null as { id: string; status: string } | null),
    listPublishedDefinitions: vi.fn(async () => [] as string[]),
    findMeaningByDefinition: vi.fn(async () => ({
      id: MEANING,
      isVerified: false,
    })),
    republishRejected: vi.fn(async () => undefined),
    ...lookupOverrides,
  };
  const links = {
    countUserAskAnswers: vi.fn(async () => 0),
    insertAskAnswer: vi.fn(async () => undefined),
    setAskWordId: vi.fn(async () => undefined),
    rejectUnverifiedMeaning: vi.fn(async () => undefined),
  };
  const createWord = {
    execute: vi.fn(async () => ({
      word: { id: WORD, status: 'published' },
    })),
  };
  const addMeaning = {
    execute: vi.fn(async () => ({
      id: MEANING,
      isVerified: false,
    })),
  };
  const uc = new AnswerJinyeAskUseCase(
    lookup,
    links,
    createWord as never,
    addMeaning as never,
  );
  return { uc, lookup, links, createWord, addMeaning };
}

describe('AnswerJinyeAskUseCase', () => {
  it('rejects a short answer before any write', async () => {
    const { uc, createWord } = harness();
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: 'ya',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(createWord.execute).not.toHaveBeenCalled();
  });

  it('rejects a published meaning with the same text', async () => {
    const { uc } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'published' })),
      listPublishedDefinitions: vi.fn(async () => ['rumah besar']),
    });
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'rumah',
        body: 'Rumah   Besar',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toMatchObject({
      details: [expect.objectContaining({ message: 'Makna ini sudah ada.' })],
    });
  });

  it('creates a word when the lemma is new', async () => {
    const { uc, createWord, links, addMeaning } = harness();
    const out = await uc.commit({
      jinyeId: JINYE,
      commentId: '01JDCOMMENT000000000000001',
      userId: USER,
      roles: ['contributor'],
      lemma: 'batang',
      body: 'pohon',
    });
    expect(createWord.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        meanings: [expect.objectContaining({ definition: 'pohon' })],
      }),
      expect.objectContaining({
        userId: USER,
        role: 'contributor',
        roles: ['contributor'],
      }),
    );
    expect(addMeaning.execute).not.toHaveBeenCalled();
    expect(links.insertAskAnswer).toHaveBeenCalledOnce();
    expect(out.isVerified).toBe(false);
  });

  it('adds a meaning and republishes a rejected lemma', async () => {
    const { uc, lookup, addMeaning, createWord } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'rejected' })),
    });
    addMeaning.execute.mockResolvedValueOnce({ id: MEANING, isVerified: false });
    const out = await uc.commit({
      jinyeId: JINYE,
      commentId: '01JDCOMMENT000000000000001',
      userId: USER,
      roles: ['reviewer'],
      lemma: 'batang',
      body: 'pohon',
    });
    expect(createWord.execute).not.toHaveBeenCalled();
    expect(addMeaning.execute).toHaveBeenCalledWith(
      WORD,
      expect.anything(),
      expect.objectContaining({
        userId: USER,
        role: 'contributor',
        roles: ['contributor'],
      }),
    );
    expect(lookup.republishRejected).toHaveBeenCalledWith(WORD);
    expect(out.isVerified).toBe(false);
  });

  it('reviewer answer on a new lemma still queues as contributor', async () => {
    const { uc, createWord } = harness();
    const out = await uc.commit({
      jinyeId: JINYE,
      commentId: '01JDCOMMENT000000000000001',
      userId: USER,
      roles: ['reviewer'],
      lemma: 'batang',
      body: 'pohon',
    });
    expect(createWord.execute).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: USER,
        role: 'contributor',
        roles: ['contributor'],
      }),
    );
    expect(out.isVerified).toBe(false);
  });

  it('stops at the tenth answer', async () => {
    const { uc, links } = harness();
    links.countUserAskAnswers.mockResolvedValueOnce(10);
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: 'pohon tinggi',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('previews a rejected lemma with verified meanings only', async () => {
    const { uc, lookup } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'rejected' })),
      listVerifiedDefinitions: vi.fn(async () => ['rumah besar']),
    });
    const out = await uc.preview('  Rumah ');
    expect(out.found).toBe(true);
    expect(out.status).toBe('rejected');
    expect(out.meanings).toEqual(['rumah besar']);
    expect(lookup.findLanguageIdByCode).toHaveBeenCalledWith('SBS');
  });

  it('rejects a reply, a sticker, and a draft word', async () => {
    const reply = harness();
    await expect(
      reply.uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: 'pohon tinggi',
        parentId: '01PARENT',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toMatchObject({
      details: [
        expect.objectContaining({
          message: 'Balasan tidak bisa jadi jawaban arti.',
        }),
      ],
    });

    const sticker = harness();
    await expect(
      sticker.uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: 'pohon tinggi',
        hasSticker: true,
        hasImages: false,
      }),
    ).rejects.toMatchObject({
      details: [expect.objectContaining({ message: 'Jawaban arti hanya teks.' })],
    });

    const draft = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'taken_down' })),
    });
    await expect(
      draft.uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: 'pohon tinggi',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toMatchObject({
      details: [
        expect.objectContaining({ message: 'Kata ini belum bisa dijawab.' }),
      ],
    });
  });

  it('rejects an answer that only repeats the lemma', async () => {
    const { uc, createWord } = harness();
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'Batang',
        body: '  batang ',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(createWord.execute).not.toHaveBeenCalled();
  });

  it('allows another answer when a rejected meaning has the same text', async () => {
    const { uc, links } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'published' })),
      listPublishedDefinitions: vi.fn(async () => [] as string[]),
    });
    links.countUserAskAnswers.mockResolvedValueOnce(1);
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'rumah',
        body: 'rumah besar',
        hasSticker: false,
        hasImages: false,
      }),
    ).resolves.toBeUndefined();
  });

  it('adds a meaning when the same user answers again', async () => {
    const { uc, addMeaning, createWord } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'published' })),
    });
    await uc.commit({
      jinyeId: JINYE,
      commentId: '01JDCOMMENT000000000000002',
      userId: USER,
      roles: ['contributor'],
      lemma: 'batang',
      body: 'pohon tinggi',
    });
    expect(createWord.execute).not.toHaveBeenCalled();
    expect(addMeaning.execute).toHaveBeenCalledOnce();
  });

  it('rejects the new meaning when the link write fails', async () => {
    const { uc, links } = harness();
    links.insertAskAnswer.mockRejectedValueOnce(new Error('db'));
    await expect(
      uc.commit({
        jinyeId: JINYE,
        commentId: '01JDCOMMENT000000000000001',
        userId: USER,
        roles: ['contributor'],
        lemma: 'batang',
        body: 'pohon',
      }),
    ).rejects.toThrow('db');
    expect(links.rejectUnverifiedMeaning).toHaveBeenCalledWith(MEANING);
  });

  it('adds a meaning when create races and the lemma then exists', async () => {
    const findActiveByLemma = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: WORD, status: 'published' });
    const { uc, createWord, addMeaning } = harness({ findActiveByLemma });
    createWord.execute.mockRejectedValueOnce(new Error('dup'));
    const out = await uc.commit({
      jinyeId: JINYE,
      commentId: '01JDCOMMENT000000000000001',
      userId: USER,
      roles: ['contributor'],
      lemma: 'batang',
      body: 'pohon',
    });
    expect(addMeaning.execute).toHaveBeenCalledOnce();
    expect(out.wordId).toBe(WORD);
  });

  it('preview misses a draft lemma', async () => {
    const { uc } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'draft' })),
    });
    const out = await uc.preview('batang');
    expect(out.found).toBe(false);
    expect(out.meanings).toEqual([]);
  });

  it('assertReady rejects a draft word that already exists', async () => {
    const { uc } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'draft' })),
    });
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: 'pohon tinggi',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toMatchObject({
      details: [
        expect.objectContaining({ message: 'Kata ini belum bisa dijawab.' }),
      ],
    });
  });

  it('commit rejects a draft lemma', async () => {
    const { uc, createWord } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'draft' })),
    });
    await expect(
      uc.commit({
        jinyeId: JINYE,
        commentId: '01JDCOMMENT000000000000001',
        userId: USER,
        roles: ['contributor'],
        lemma: 'batang',
        body: 'pohon',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(createWord.execute).not.toHaveBeenCalled();
  });

  it('throws when create succeeds but meaning row is missing', async () => {
    const { uc } = harness({
      findMeaningByDefinition: vi.fn(async () => null),
    });
    await expect(
      uc.commit({
        jinyeId: JINYE,
        commentId: '01JDCOMMENT000000000000001',
        userId: USER,
        roles: ['contributor'],
        lemma: 'batang',
        body: 'pohon',
      }),
    ).rejects.toMatchObject({
      details: [
        expect.objectContaining({ message: 'Makna tidak tersimpan. Coba lagi ya.' }),
      ],
    });
  });

  it('rethrows create race when the lemma is still missing or draft', async () => {
    const gone = harness({
      findActiveByLemma: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null),
    });
    gone.createWord.execute.mockRejectedValueOnce(new Error('dup'));
    await expect(
      gone.uc.commit({
        jinyeId: JINYE,
        commentId: '01JDCOMMENT000000000000001',
        userId: USER,
        roles: ['contributor'],
        lemma: 'batang',
        body: 'pohon',
      }),
    ).rejects.toThrow('dup');

    const draft = harness({
      findActiveByLemma: vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: WORD, status: 'draft' }),
    });
    draft.createWord.execute.mockRejectedValueOnce(new Error('dup'));
    await expect(
      draft.uc.commit({
        jinyeId: JINYE,
        commentId: '01JDCOMMENT000000000000001',
        userId: USER,
        roles: ['contributor'],
        lemma: 'batang',
        body: 'pohon',
      }),
    ).rejects.toThrow('dup');
  });

  it('preview returns empty for blank, long, newline, or missing language', async () => {
    const { uc, lookup } = harness();
    expect((await uc.preview('   ')).found).toBe(false);
    expect((await uc.preview('a'.repeat(81))).found).toBe(false);
    expect((await uc.preview('ba\ntang')).found).toBe(false);
    lookup.findLanguageIdByCode.mockResolvedValueOnce(null as never);
    expect((await uc.preview('batang')).found).toBe(false);
  });

  it('preview treats missing verified list as empty meanings', async () => {
    const { uc } = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'published' })),
    });
    const out = await uc.preview('batang');
    expect(out.found).toBe(true);
    expect(out.meanings).toEqual([]);
  });

  it('commit fails when Sambas or Indonesian language is missing', async () => {
    const noSbs = harness({
      findLanguageIdByCode: vi.fn(async () => null),
    });
    await expect(
      noSbs.uc.commit({
        jinyeId: JINYE,
        commentId: '01JDCOMMENT000000000000001',
        userId: USER,
        roles: ['contributor'],
        lemma: 'batang',
        body: 'pohon',
      }),
    ).rejects.toMatchObject({
      details: [
        expect.objectContaining({ message: 'Bahasa Sambas belum tersedia.' }),
      ],
    });

    const noIdn = harness({
      findActiveByLemma: vi.fn(async () => ({ id: WORD, status: 'published' })),
      findLanguageIdByCode: vi.fn(async (code: string) =>
        code === 'SBS' ? 'lang-sbs' : null,
      ),
    });
    await expect(
      noIdn.uc.commit({
        jinyeId: JINYE,
        commentId: '01JDCOMMENT000000000000001',
        userId: USER,
        roles: ['contributor'],
        lemma: 'batang',
        body: 'pohon',
        requestId: 'req-1',
      }),
    ).rejects.toMatchObject({
      details: [
        expect.objectContaining({ message: 'Bahasa Indonesia belum tersedia.' }),
      ],
    });
  });

  it('assertReady allows a lemma that is not in the dictionary yet', async () => {
    const { uc } = harness();
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: 'pohon tinggi',
        hasSticker: false,
        hasImages: false,
      }),
    ).resolves.toBeUndefined();
  });

  it('rejects a dash-only answer', async () => {
    const { uc } = harness();
    await expect(
      uc.assertReady({
        jinyeId: JINYE,
        userId: USER,
        lemma: 'batang',
        body: '-',
        hasSticker: false,
        hasImages: false,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
