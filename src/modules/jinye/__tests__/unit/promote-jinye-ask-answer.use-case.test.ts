import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PromoteJinyeAskAnswerUseCase } from '../../application/use-cases/promote-jinye-ask-answer.use-case';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/shared/errors/app-error';

const JINYE = '01JDJINYE00000000000000001';
const COMMENT = '01JDCOMMENT000000000000001';
const ACTOR = '01JDUSER000000000000000001';
const WORD = '01JDWORD000000000000000001';
const MEANING = '01JDMEANING00000000000001';

function harness() {
  const repo = {
    findById: vi.fn(async () => ({
      id: JINYE,
      status: 'published',
      askLemma: 'batang',
      bodyOriginal: null,
    })),
    findCommentById: vi.fn(async () => ({
      id: COMMENT,
      jinyeId: JINYE,
      status: 'published',
      body: 'pohon',
    })),
    findAskMeaningForComment: vi.fn(async () => ({
      jinyeId: JINYE,
      meaningId: MEANING,
      wordId: WORD,
      isVerified: false,
      status: 'published',
    })),
    listPublishedMeaningDefinitions: vi.fn(async () => ['pohon']),
    updateAskAnswerCommentText: vi.fn(async () => ({ id: COMMENT })),
    markCommentLemmaLinksStale: vi.fn(async () => 0),
    syncAskMeaningText: vi.fn(async () => undefined),
  };
  const verifyMeaning = {
    execute: vi.fn(async () => ({ wordId: WORD })),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const uc = new PromoteJinyeAskAnswerUseCase(
    repo as never,
    verifyMeaning,
    audit as never,
  );
  return { uc, repo, verifyMeaning, audit };
}

const baseCmd = {
  jinyeId: JINYE,
  commentId: COMMENT,
  actorId: ACTOR,
  roles: ['reviewer'],
};

describe('PromoteJinyeAskAnswerUseCase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('promotes a pending answer without editing text', async () => {
    const { uc, repo, verifyMeaning, audit } = harness();
    const out = await uc.execute(baseCmd);
    expect(repo.updateAskAnswerCommentText).not.toHaveBeenCalled();
    expect(verifyMeaning.execute).toHaveBeenCalledWith({
      meaningId: MEANING,
      verified: true,
      actorId: ACTOR,
      requestId: null,
    });
    const withReq = harness();
    await withReq.uc.execute({ ...baseCmd, requestId: 'req-1', roles: ['editor'] });
    expect(withReq.verifyMeaning.execute).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'req-1' }),
    );
    expect(audit.record).toHaveBeenCalledOnce();
    expect(out).toEqual({
      commentId: COMMENT,
      meaningId: MEANING,
      wordId: WORD,
      body: 'pohon',
      isVerified: true,
    });
  });

  it('edits text then verifies', async () => {
    const { uc, repo, verifyMeaning } = harness();
    const out = await uc.execute({ ...baseCmd, body: '  pohon tinggi  ' });
    expect(repo.updateAskAnswerCommentText).toHaveBeenCalledWith({
      commentId: COMMENT,
      editorId: ACTOR,
      body: 'pohon tinggi',
      bodyOriginal: null,
    });
    expect(repo.syncAskMeaningText).toHaveBeenCalledWith(MEANING, 'pohon tinggi');
    expect(repo.markCommentLemmaLinksStale).toHaveBeenCalledWith(COMMENT);
    expect(verifyMeaning.execute).toHaveBeenCalledOnce();
    expect(out.body).toBe('pohon tinggi');
  });

  it('treats the same body as promote without edit', async () => {
    const { uc, repo } = harness();
    await uc.execute({ ...baseCmd, body: 'pohon' });
    expect(repo.updateAskAnswerCommentText).not.toHaveBeenCalled();
  });

  it('treats blank body as promote without edit', async () => {
    const { uc, repo } = harness();
    await uc.execute({ ...baseCmd, body: '   ' });
    expect(repo.updateAskAnswerCommentText).not.toHaveBeenCalled();
  });

  it('rejects a non-verifier', async () => {
    const { uc, verifyMeaning } = harness();
    await expect(
      uc.execute({ ...baseCmd, roles: ['contributor'] }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(verifyMeaning.execute).not.toHaveBeenCalled();
  });

  it('404 when jinye is missing, unpublished, or not an ask', async () => {
    const missing = harness();
    missing.repo.findById.mockResolvedValueOnce(null as never);
    await expect(missing.uc.execute(baseCmd)).rejects.toBeInstanceOf(NotFoundError);

    const archived = harness();
    archived.repo.findById.mockResolvedValueOnce({
      id: JINYE,
      status: 'archived',
      askLemma: 'batang',
      bodyOriginal: null,
    });
    await expect(archived.uc.execute(baseCmd)).rejects.toBeInstanceOf(NotFoundError);

    const plain = harness();
    plain.repo.findById.mockResolvedValueOnce({
      id: JINYE,
      status: 'published',
      askLemma: null as never,
      bodyOriginal: null,
    });
    await expect(plain.uc.execute(baseCmd)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('404 when comment is missing or belongs to another jinye', async () => {
    const missing = harness();
    missing.repo.findCommentById.mockResolvedValueOnce(null as never);
    await expect(missing.uc.execute(baseCmd)).rejects.toBeInstanceOf(NotFoundError);

    const other = harness();
    other.repo.findCommentById.mockResolvedValueOnce({
      id: COMMENT,
      jinyeId: '01OTHER',
      status: 'published',
      body: 'pohon',
    });
    await expect(other.uc.execute(baseCmd)).rejects.toBeInstanceOf(NotFoundError);

    const taken = harness();
    taken.repo.findCommentById.mockResolvedValueOnce({
      id: COMMENT,
      jinyeId: JINYE,
      status: 'taken_down',
      body: 'pohon',
    });
    await expect(taken.uc.execute(baseCmd)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('404 when the comment is not an ask answer on this jinye', async () => {
    const none = harness();
    none.repo.findAskMeaningForComment.mockResolvedValueOnce(null as never);
    await expect(none.uc.execute(baseCmd)).rejects.toMatchObject({
      errorCode: 'JINYE_ASK_ANSWER_NOT_FOUND',
    });

    const cross = harness();
    cross.repo.findAskMeaningForComment.mockResolvedValueOnce({
      jinyeId: '01OTHER',
      meaningId: MEANING,
      wordId: WORD,
      isVerified: false,
      status: 'published',
    });
    await expect(cross.uc.execute(baseCmd)).rejects.toMatchObject({
      errorCode: 'JINYE_ASK_ANSWER_NOT_FOUND',
    });
  });

  it('409 when the meaning is already verified', async () => {
    const { uc, repo } = harness();
    repo.findAskMeaningForComment.mockResolvedValueOnce({
      jinyeId: JINYE,
      meaningId: MEANING,
      wordId: WORD,
      isVerified: true,
      status: 'published',
    });
    await expect(uc.execute(baseCmd)).rejects.toBeInstanceOf(ConflictError);
  });

  it('400 when the meaning is rejected', async () => {
    const { uc, repo } = harness();
    repo.findAskMeaningForComment.mockResolvedValueOnce({
      jinyeId: JINYE,
      meaningId: MEANING,
      wordId: WORD,
      isVerified: false,
      status: 'rejected',
    });
    await expect(uc.execute(baseCmd)).rejects.toBeInstanceOf(ValidationError);
  });

  it('400 when edited text is invalid', async () => {
    const short = harness();
    await expect(
      short.uc.execute({ ...baseCmd, body: 'ya' }),
    ).rejects.toBeInstanceOf(ValidationError);

    const lemma = harness();
    await expect(
      lemma.uc.execute({ ...baseCmd, body: 'Batang' }),
    ).rejects.toBeInstanceOf(ValidationError);

    const dup = harness();
    dup.repo.listPublishedMeaningDefinitions.mockResolvedValueOnce([
      'pohon',
      'kayu besar',
    ]);
    await expect(
      dup.uc.execute({ ...baseCmd, body: 'Kayu   Besar' }),
    ).rejects.toMatchObject({
      details: [expect.objectContaining({ message: 'Makna ini sudah ada.' })],
    });

    const long = harness();
    await expect(
      long.uc.execute({ ...baseCmd, body: 'a'.repeat(501) }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('404 when comment update misses', async () => {
    const { uc, repo } = harness();
    repo.updateAskAnswerCommentText.mockResolvedValueOnce(null as never);
    await expect(
      uc.execute({ ...baseCmd, body: 'pohon tinggi' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('allows editing to the current meaning text after normalize', async () => {
    const { uc, repo } = harness();
    repo.listPublishedMeaningDefinitions.mockResolvedValueOnce(['pohon']);
    const out = await uc.execute({ ...baseCmd, body: 'Pohon' });
    expect(out.body).toBe('Pohon');
    expect(repo.updateAskAnswerCommentText).toHaveBeenCalledOnce();
  });

  it('uses body_original as lemma when ask lemma is censored', async () => {
    const { uc, repo } = harness();
    repo.findById.mockResolvedValueOnce({
      id: JINYE,
      status: 'published',
      askLemma: '***',
      bodyOriginal: 'batang' as never,
    });
    await expect(
      uc.execute({ ...baseCmd, body: 'batang' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('skips duplicate check when listPublishedMeaningDefinitions is absent', async () => {
    const { uc, repo } = harness();
    repo.listPublishedMeaningDefinitions = undefined as never;
    const out = await uc.execute({ ...baseCmd, body: 'pohon tinggi' });
    expect(out.body).toBe('pohon tinggi');
  });

  it('404 when findAskMeaningForComment is absent', async () => {
    const { uc, repo } = harness();
    repo.findAskMeaningForComment = undefined as never;
    await expect(uc.execute(baseCmd)).rejects.toMatchObject({
      errorCode: 'JINYE_ASK_ANSWER_NOT_FOUND',
    });
  });

  it('404 when updateAskAnswerCommentText is absent', async () => {
    const { uc, repo } = harness();
    repo.updateAskAnswerCommentText = undefined as never;
    await expect(
      uc.execute({ ...baseCmd, body: 'pohon tinggi' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('still verifies when syncAskMeaningText is absent', async () => {
    const { uc, repo, verifyMeaning } = harness();
    repo.syncAskMeaningText = undefined as never;
    const out = await uc.execute({ ...baseCmd, body: 'pohon tinggi' });
    expect(out.isVerified).toBe(true);
    expect(verifyMeaning.execute).toHaveBeenCalledOnce();
  });

  it('rejects a dash-only edited body', async () => {
    const { uc } = harness();
    await expect(
      uc.execute({ ...baseCmd, body: '-' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
