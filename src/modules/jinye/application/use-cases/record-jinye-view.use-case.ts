import { NotFoundError } from '@/shared/errors/app-error';

type ViewRepo = {
  markViewed(input: {
    viewerId: string;
    jinyeId: string;
    seenAt?: Date;
    now?: Date;
    ttlHours?: number;
  }): Promise<'recorded' | 'noop' | 'missing'>;
};

export class RecordJinyeViewUseCase {
  constructor(private readonly repo: ViewRepo) {}

  async execute(input: { jinyeId: string; viewerId: string }): Promise<void> {
    // Satu roundtrip validasi + insert (markViewed select tipis, bukan findById).
    const result = await this.repo.markViewed({
      jinyeId: input.jinyeId,
      viewerId: input.viewerId,
    });
    if (result === 'missing') {
      throw new NotFoundError('JINYE_NOT_FOUND', 'Jinye tidak ditemukan');
    }
  }
}
