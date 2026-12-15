import type { JinyeAuthorMuteRepository } from '@/modules/jinye-author-mute/domain/repositories/jinye-author-mute.repository';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import { NotFoundError } from '@/shared/errors/app-error';
import type { Jinye, JinyeMyAnswer } from '../../domain/entities/jinye.entity';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

export class GetJinyeDetailUseCase {
  constructor(
    private readonly repo: JinyeRepository,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlocked'>,
    private readonly jinyeMutes?: Pick<JinyeAuthorMuteRepository, 'isMuted'>,
  ) {}

  async execute(input: {
    id: string;
    viewerId?: string | null;
    viewerIsAdmin?: boolean;
  }): Promise<Jinye & { isPinned: boolean; myAnswer: JinyeMyAnswer | null }> {
    const row = await this.repo.findById(input.id);
    if (!row) throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');

    if (row.status !== 'published') {
      const isOwner = input.viewerId != null && input.viewerId === row.userId;
      if (!isOwner && !input.viewerIsAdmin) {
        throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
      }
    }

    if (input.viewerId && !input.viewerIsAdmin) {
      if (
        this.userBlocks &&
        (await this.userBlocks.isBlocked(input.viewerId, row.userId))
      ) {
        throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
      }
      if (
        this.jinyeMutes &&
        (await this.jinyeMutes.isMuted(input.viewerId, row.userId))
      ) {
        throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
      }
    }

    const pinnedId = await this.repo.getPinnedJinyeId(row.userId);
    const myAnswer =
      input.viewerId && this.repo.summarizeViewerAnswers
        ? await this.repo.summarizeViewerAnswers({
            jinyeId: row.id,
            userId: input.viewerId,
          })
        : null;
    return { ...row, isPinned: pinnedId === row.id, myAnswer };
  }
}
