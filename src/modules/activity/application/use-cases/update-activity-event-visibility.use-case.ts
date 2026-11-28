import { BadRequestError, ForbiddenError, NotFoundError } from '@/shared/errors/app-error';
import type { ActivityEventVisibility } from '../../domain/entities/activity-event.entity';
import type { ActivityEventRepository } from '../../domain/repositories/activity-event.repository';

export class UpdateActivityEventVisibilityUseCase {
  constructor(private readonly eventRepo: ActivityEventRepository) {}

  async execute(
    eventId: string,
    actorId: string,
    visibility: ActivityEventVisibility,
  ): Promise<{ id: string; visibility: ActivityEventVisibility }> {
    const result = await this.eventRepo.updateVisibilityByOwner(
      eventId,
      actorId,
      visibility,
    );
    if (result === 'not_found') {
      throw new NotFoundError('ACTIVITY_EVENT_NOT_FOUND', 'Aktivitas tidak ditemukan');
    }
    if (result === 'forbidden') {
      throw new ForbiddenError('FORBIDDEN', 'Kamu hanya bisa mengubah visibilitas aktivitas milikmu sendiri');
    }
    if (result === 'unsupported') {
      throw new BadRequestError(
        'UNSUPPORTED_ACTIVITY_VISIBILITY',
        'Visibilitas jenis aktivitas ini tidak bisa diubah',
      );
    }
    return { id: eventId, visibility };
  }
}
