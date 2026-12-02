import type { SyncUserInboxBadgeUseCase } from '@/modules/device/application/use-cases/sync-user-inbox-badge.use-case';
import type { NotificationRepository } from '../../domain/repositories/notification.repository';

export class MarkAllNotificationsReadUseCase {
  constructor(
    private readonly notificationRepo: NotificationRepository,
    private readonly syncBadge?: SyncUserInboxBadgeUseCase,
  ) {}

  async execute(userId: string): Promise<number> {
    const updated = await this.notificationRepo.markAllRead(userId);
    if (this.syncBadge) {
      await this.syncBadge.execute(userId).catch(() => undefined);
    }
    return updated;
  }
}
