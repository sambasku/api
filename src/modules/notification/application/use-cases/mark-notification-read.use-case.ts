import { NotFoundError } from '@/shared/errors/app-error';
import type { SyncUserInboxBadgeUseCase } from '@/modules/device/application/use-cases/sync-user-inbox-badge.use-case';
import type { NotificationRepository } from '../../domain/repositories/notification.repository';

export class MarkNotificationReadUseCase {
  constructor(
    private readonly notificationRepo: NotificationRepository,
    private readonly syncBadge?: SyncUserInboxBadgeUseCase,
  ) {}

  async execute(userId: string, id: string): Promise<{ alreadyRead: boolean }> {
    const result = await this.notificationRepo.markRead(userId, id);
    if (result === 'not_found') {
      throw new NotFoundError(
        'NOTIFICATION_NOT_FOUND',
        'Notifikasi dengan id tersebut tidak ditemukan',
      );
    }
    if (this.syncBadge) {
      await this.syncBadge.execute(userId).catch(() => undefined);
    }
    return { alreadyRead: result === 'already_read' };
  }
}
