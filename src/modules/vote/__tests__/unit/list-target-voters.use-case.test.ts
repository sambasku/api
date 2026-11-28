import { describe, it, expect, vi } from 'vitest';
import { ListTargetVotersUseCase } from '../../application/use-cases/list-target-voters.use-case';
import type { VoteRepository } from '../../domain/repositories/vote.repository';

function makeDeps() {
  const voteRepo = {
    listVotersByTarget: vi.fn().mockResolvedValue({
      items: [],
      meta: { limit: 20, nextCursor: null, hasMore: false },
    }),
  } as unknown as VoteRepository;
  return { voteRepo, useCase: new ListTargetVotersUseCase(voteRepo) };
}

describe('ListTargetVotersUseCase', () => {
  it('meneruskan target, limit, cursor ke repo (satu panggilan)', async () => {
    const { useCase, voteRepo } = makeDeps();

    await useCase.execute({
      target: { entityType: 'meaning', entityId: '01MEANING00000000000000001' },
      limit: 20,
      cursor: '01M3CP8SCJ29RNFWJ39DAYZEN2',
    });

    expect(voteRepo.listVotersByTarget).toHaveBeenCalledTimes(1);
    expect(voteRepo.listVotersByTarget).toHaveBeenCalledWith(
      { entityType: 'meaning', entityId: '01MEANING00000000000000001' },
      20,
      '01M3CP8SCJ29RNFWJ39DAYZEN2',
    );
  });

  it('cursor kosong → null ke repo', async () => {
    const { useCase, voteRepo } = makeDeps();
    await useCase.execute({
      target: { entityType: 'comment', entityId: '01COMMENT00000000000000001' },
      limit: 10,
    });
    expect(voteRepo.listVotersByTarget).toHaveBeenCalledWith(
      { entityType: 'comment', entityId: '01COMMENT00000000000000001' },
      10,
      null,
    );
  });
});
