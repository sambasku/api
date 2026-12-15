import { ValidationError } from '@/shared/errors/app-error';
import type { AddMeaningUseCase } from '@/modules/word/application/use-cases/add-meaning.use-case';
import type {
  Actor,
  CreateWordUseCase,
} from '@/modules/word/application/use-cases/create-word.use-case';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';

const ANSWER_CAP = 10;

export function normalizeAskText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id');
}

function meaningfulChars(value: string): string {
  return value.replace(/[^\p{L}\p{N}]+/gu, '');
}

export interface JinyeAskWordLookup {
  findLanguageIdByCode(code: string): Promise<string | null>;
  findActiveByLemma(
    languageId: string,
    lemma: string,
  ): Promise<{ id: string; status: string } | null>;
  listPublishedDefinitions(wordId: string): Promise<string[]>;
  listVerifiedDefinitions?(wordId: string): Promise<string[]>;
  findMeaningByDefinition(
    wordId: string,
    definition: string,
  ): Promise<{ id: string; isVerified: boolean } | null>;
  republishRejected(wordId: string): Promise<void>;
}

export interface JinyeAskLinkStore {
  countUserAskAnswers(jinyeId: string, userId: string): Promise<number>;
  insertAskAnswer(input: {
    jinyeId: string;
    commentId: string;
    userId: string;
    wordId: string;
    meaningId: string;
  }): Promise<void>;
  setAskWordId(jinyeId: string, wordId: string): Promise<void>;
  rejectUnverifiedMeaning(meaningId: string): Promise<void>;
}

export class AnswerJinyeAskUseCase {
  constructor(
    private readonly lookup: JinyeAskWordLookup,
    private readonly links: JinyeAskLinkStore,
    private readonly createWord: Pick<CreateWordUseCase, 'execute'>,
    private readonly addMeaning: Pick<AddMeaningUseCase, 'execute'>,
  ) {}

  /** Cek sebelum komentar disimpan. Lempar = tidak ada komentar, tidak ada makna. */
  async assertReady(input: {
    jinyeId: string;
    userId: string;
    lemma: string;
    body: string;
    parentId?: string | null;
    hasSticker: boolean;
    hasImages: boolean;
  }): Promise<void> {
    if (input.parentId) {
      throw new ValidationError([
        { field: 'as_answer', message: 'Balasan tidak bisa jadi jawaban arti.' },
      ]);
    }
    if (input.hasSticker || input.hasImages) {
      throw new ValidationError([
        { field: 'as_answer', message: 'Jawaban arti hanya teks.' },
      ]);
    }
    const body = input.body.trim();
    const lemma = input.lemma.trim();
    if (body === '-' || meaningfulChars(body).length < 3) {
      throw new ValidationError([
        {
          field: 'body',
          message: 'Artinya terlalu pendek. Tulis minimal 3 huruf.',
        },
      ]);
    }
    if (normalizeAskText(body) === normalizeAskText(lemma)) {
      throw new ValidationError([
        {
          field: 'body',
          message: 'Jawaban tidak boleh sama dengan kata yang ditanya.',
        },
      ]);
    }
    const count = await this.links.countUserAskAnswers(input.jinyeId, input.userId);
    if (count >= ANSWER_CAP) {
      throw new ValidationError([
        {
          field: 'as_answer',
          message: 'Kamu sudah menjawab 10 kali di pertanyaan ini.',
        },
      ]);
    }
    const word = await this.findTarget(lemma);
    if (!word) return;
    if (word.status !== 'published' && word.status !== 'rejected') {
      throw new ValidationError([
        { field: 'as_answer', message: 'Kata ini belum bisa dijawab.' },
      ]);
    }
    const definitions = await this.lookup.listPublishedDefinitions(word.id);
    const wanted = normalizeAskText(body);
    if (definitions.some((d) => normalizeAskText(d) === wanted)) {
      throw new ValidationError([
        { field: 'body', message: 'Makna ini sudah ada.' },
      ]);
    }
  }

  async commit(input: {
    jinyeId: string;
    commentId: string;
    userId: string;
    roles: string[];
    lemma: string;
    body: string;
    requestId?: string | null;
  }): Promise<{ wordId: string; meaningId: string; isVerified: boolean }> {
    const actor: Actor = {
      userId: input.userId,
      role: input.roles.find((r) => isVerifierRole(r)) ?? input.roles[0] ?? 'contributor',
      roles: input.roles,
      requestId: input.requestId ?? null,
    };
    const text = input.body.trim();
    const lemma = input.lemma.trim();
    let word = await this.findTarget(lemma);
    if (word && word.status !== 'published' && word.status !== 'rejected') {
      throw new ValidationError([
        { field: 'as_answer', message: 'Kata ini belum bisa dijawab.' },
      ]);
    }

    let meaningId: string;
    let isVerified: boolean;
    if (!word) {
      try {
        const created = await this.createWord.execute(
          {
            languageId: '',
            lemma,
            wordType: 'word',
            usageLabels: [],
            meanings: [
              {
                wordClassId: null,
                definition: text,
                orderIndex: 0,
                translations: [
                  {
                    languageId: '',
                    translationText: text,
                    translationType: 'direct',
                  },
                ],
              },
            ],
            categoryIds: [],
            relatedWords: [],
            status: 'published',
          },
          actor,
        );
        word = { id: created.word.id, status: created.word.status };
        const meaning = await this.lookup.findMeaningByDefinition(word.id, text);
        if (!meaning) {
          throw new ValidationError([
            { field: 'body', message: 'Makna tidak tersimpan. Coba lagi ya.' },
          ]);
        }
        meaningId = meaning.id;
        isVerified = meaning.isVerified;
      } catch (err) {
        // ponytail: lemma tidak unik. Yang kalah lomba menambah makna pada kata yang menang.
        const again = await this.findTarget(lemma);
        if (!again || (again.status !== 'published' && again.status !== 'rejected')) {
          throw err;
        }
        word = again;
        const added = await this.addToWord(word.id, text, actor);
        meaningId = added.id;
        isVerified = added.isVerified;
      }
    } else {
      const added = await this.addToWord(word.id, text, actor);
      meaningId = added.id;
      isVerified = added.isVerified;
    }

    if (word.status === 'rejected') {
      await this.lookup.republishRejected(word.id);
    }

    try {
      await this.links.setAskWordId(input.jinyeId, word.id);
      await this.links.insertAskAnswer({
        jinyeId: input.jinyeId,
        commentId: input.commentId,
        userId: input.userId,
        wordId: word.id,
        meaningId,
      });
    } catch (err) {
      await this.links.rejectUnverifiedMeaning(meaningId);
      throw err;
    }

    return { wordId: word.id, meaningId, isVerified };
  }

  async preview(raw: string): Promise<{
    found: boolean;
    lemma: string;
    status: string | null;
    meanings: string[];
  }> {
    const lemma = raw.trim().replace(/\s+/g, ' ');
    const empty = {
      found: false,
      lemma,
      status: null as string | null,
      meanings: [] as string[],
    };
    if (!lemma || lemma.length > 80 || /[\r\n]/.test(raw)) return empty;
    const languageId = await this.lookup.findLanguageIdByCode('SBS');
    if (!languageId) return empty;
    const word = await this.lookup.findActiveByLemma(languageId, lemma);
    if (!word || (word.status !== 'published' && word.status !== 'rejected')) {
      return empty;
    }
    const meanings = (await this.lookup.listVerifiedDefinitions?.(word.id)) ?? [];
    return { found: true, lemma, status: word.status, meanings };
  }

  private async findTarget(lemma: string) {
    const languageId = await this.lookup.findLanguageIdByCode('SBS');
    if (!languageId) {
      throw new ValidationError([
        { field: 'as_answer', message: 'Bahasa Sambas belum tersedia.' },
      ]);
    }
    return this.lookup.findActiveByLemma(languageId, lemma);
  }

  private async addToWord(wordId: string, text: string, actor: Actor) {
    const languageId = await this.lookup.findLanguageIdByCode('IDN');
    if (!languageId) {
      throw new ValidationError([
        { field: 'body', message: 'Bahasa Indonesia belum tersedia.' },
      ]);
    }
    return this.addMeaning.execute(
      wordId,
      {
        definition: text,
        translations: [
          {
            languageId,
            translationText: text,
            translationType: 'direct',
          },
        ],
      },
      actor,
    );
  }
}
