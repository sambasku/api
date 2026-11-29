import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import { ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import type { JinyeViewer } from '../../domain/entities/jinye.entity';
import type { JinyeRepository } from '../../domain/repositories/jinye.repository';

type ViewerRepo = Pick<JinyeRepository, 'findById'> & {
  listViewers(input: {
    jinyeId: string;
    limit: number;
    cursor?: string;
  }): Promise<CursorPage<JinyeViewer>>;
};

export class ListJinyeViewersUseCase {
  constructor(private readonly repo: ViewerRepo) {}

  async execute(input: {
    jinyeId: string;
    actorId: string;
    limit?: number;
    cursor?: string;
  }): Promise<CursorPage<JinyeViewer>> {
    const jinye = await this.repo.findById(input.jinyeId);
    const cutoff = new Date(Date.now() - 25 * 60 * 60 * 1000);
    if (!jinye || jinye.status !== 'published' || jinye.createdAt < cutoff) {
      throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
    }
    if (jinye.userId !== input.actorId) {
      throw new ForbiddenError('FORBIDDEN', 'Kamu tidak bisa lihat daftar penonton ini');
    }
    return this.repo.listViewers({
      jinyeId: input.jinyeId,
      limit: Math.min(Math.max(input.limit ?? 20, 1), 50),
      cursor: input.cursor,
    });
  }
}
