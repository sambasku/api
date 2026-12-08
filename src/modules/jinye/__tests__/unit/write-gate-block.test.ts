import { describe, expect, it, vi } from 'vitest';
import { CreateJinyeCommentUseCase } from '../../application/use-cases/create-jinye-comment.use-case';
import { PutJinyeReactionUseCase } from '../../application/use-cases/jinye-reaction.use-cases';

const AUTHOR = '01JDAUTHOR00000000000000001';
const ACTOR = '01JDACTOR000000000000000001';
const JINYE_ID = '01JDJINYE00000000000000001';

describe('Jinye write-gate BLOCKED_INTERACTION', () => {
  it('create comment → 403 when either-way blocked', async () => {
    const repo = {
      findById: vi.fn(async () => ({
        id: JINYE_ID,
        userId: AUTHOR,
        status: 'published',
      })),
      createComment: vi.fn(),
    };
    const blocks = { isBlockedEitherWay: vi.fn(async () => true) };
    const uc = new CreateJinyeCommentUseCase(
      repo as never,
      { record: vi.fn() } as never,
      { listAllActiveWords: vi.fn(async () => []) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      blocks,
    );
    await expect(
      uc.execute({ jinyeId: JINYE_ID, userId: ACTOR, body: 'halo' }),
    ).rejects.toMatchObject({ errorCode: 'BLOCKED_INTERACTION', statusCode: 403 });
    expect(repo.createComment).not.toHaveBeenCalled();
  });

  it('put reaction → 403 when either-way blocked', async () => {
    const jinyeRepo = {
      findById: vi.fn(async () => ({
        id: JINYE_ID,
        userId: AUTHOR,
        status: 'published',
      })),
    };
    const reactions = { upsert: vi.fn(), getSummary: vi.fn() };
    const blocks = { isBlockedEitherWay: vi.fn(async () => true) };
    const uc = new PutJinyeReactionUseCase(
      jinyeRepo as never,
      reactions as never,
      undefined,
      blocks,
    );
    await expect(
      uc.execute({ jinyeId: JINYE_ID, userId: ACTOR, kind: 'love' }),
    ).rejects.toMatchObject({ errorCode: 'BLOCKED_INTERACTION', statusCode: 403 });
    expect(reactions.upsert).not.toHaveBeenCalled();
  });
});
