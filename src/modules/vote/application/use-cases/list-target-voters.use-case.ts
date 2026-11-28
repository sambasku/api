import type {
  TargetVotersListResult,
  VoteRepository,
  VoteTarget,
} from '../../domain/repositories/vote.repository';

export interface ListTargetVotersCommand {
  target: VoteTarget;
  limit: number;
  cursor?: string | null;
}

/** Daftar pemilih satu target. Cursor validasi di validator (opaqueId). */
export class ListTargetVotersUseCase {
  constructor(private readonly voteRepo: VoteRepository) {}

  async execute(cmd: ListTargetVotersCommand): Promise<TargetVotersListResult> {
    return this.voteRepo.listVotersByTarget(
      cmd.target,
      cmd.limit,
      cmd.cursor ?? null,
    );
  }
}
