import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import type { NotificationRepository } from '@/modules/notification/domain/repositories/notification.repository';
import type { DeviceTokenRepository } from '../../domain/repositories/device-token.repository';
import { clampAppIconBadge } from '../app-icon-badge';
import type { PushSenderPort } from '../ports/push-sender.port';
import { revokeDeadTokens } from '../revoke-dead-tokens';

/** Push diam (tanpa banner) agar badge icon sinkron lintas device setelah mark-read. */
export class SyncUserInboxBadgeUseCase {
  constructor(
    private readonly deviceTokenRepo: DeviceTokenRepository,
    private readonly pushSender: PushSenderPort,
    private readonly notificationRepo: NotificationRepository,
  ) {}

  async execute(userId: string): Promise<void> {
    if (
      !userId ||
      userId === ANONIM_USER_ID ||
      userId === CSV_IMPORTER_USER_ID
    ) {
      return;
    }
    if (!this.pushSender.isConfigured) return;

    const tokens = await this.deviceTokenRepo.listActiveFcmTokensByUserId(userId);
    if (tokens.length === 0) return;

    const unread = await this.notificationRepo.countUnread(userId);
    const badge = clampAppIconBadge(unread);
    const result = await this.pushSender.sendBadgeSync(tokens, badge, unread);
    await revokeDeadTokens(this.deviceTokenRepo, result);
  }
}