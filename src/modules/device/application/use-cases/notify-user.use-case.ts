import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import type { NotificationRepository } from '@/modules/notification/domain/repositories/notification.repository';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import type { DeviceTokenRepository } from '../../domain/repositories/device-token.repository';
import { clampAppIconBadge } from '../app-icon-badge';
import type { PushSenderPort } from '../ports/push-sender.port';
import { revokeDeadTokens } from '../revoke-dead-tokens';

export interface NotifyUserCommand {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  /** Pelaku aksi; jika sama dengan userId, push ke diri sendiri dilewati. */
  actorId?: string;
}

function log(level: 'info' | 'warn' | 'error', msg: string, obj: Record<string, unknown> = {}) {
  // console.* agar Workers Logs menangkap tanpa import logger→env (unit test aman).
  const line = JSON.stringify({ level, time: new Date().toISOString(), msg, ...obj });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

/** Fan-out FCM ke semua device aktif user. Best-effort (tidak throw). */
export class NotifyUserUseCase {
  constructor(
    private readonly deviceTokenRepo: DeviceTokenRepository,
    private readonly pushSender: PushSenderPort,
    private readonly notificationRepo?: NotificationRepository,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlocked'>,
  ) {}

  async execute(cmd: NotifyUserCommand): Promise<void> {
    try {
      if (
        !cmd.userId ||
        cmd.userId === ANONIM_USER_ID ||
        cmd.userId === CSV_IMPORTER_USER_ID
      ) {
        log('info', 'push skipped: user sistem (anonim/csv)', {
          user_id: cmd.userId,
        });
        return;
      }

      if (cmd.actorId && cmd.actorId === cmd.userId) {
        log('info', 'push skipped: actor adalah penerima (self-notify)', {
          user_id: cmd.userId,
        });
        return;
      }

      if (
        cmd.actorId &&
        this.userBlocks &&
        (await this.userBlocks.isBlocked(cmd.userId, cmd.actorId))
      ) {
        log('info', 'push skipped: penerima memblokir actor', {
          user_id: cmd.userId,
          actor_id: cmd.actorId,
        });
        return;
      }

      if (!this.pushSender.isConfigured) {
        log('warn', 'push skipped: FIREBASE_* belum dikonfigurasi (NoopPushSender)', {
          user_id: cmd.userId,
        });
        return;
      }

      const tokens = await this.deviceTokenRepo.listActiveFcmTokensByUserId(cmd.userId);
      if (tokens.length === 0) {
        log('warn', 'push skipped: tidak ada device_tokens aktif untuk user', {
          user_id: cmd.userId,
        });
        return;
      }

      let badge: number | undefined;
      if (this.notificationRepo) {
        const unread = await this.notificationRepo.countUnread(cmd.userId);
        badge = clampAppIconBadge(unread);
      }

      const result = await this.pushSender.send(tokens, {
        title: cmd.title,
        body: cmd.body,
        data: cmd.data,
        badge,
      });

      log('info', 'push fan-out done', {
        user_id: cmd.userId,
        success: result.success.length,
        failed: result.failed.length,
      });

      await revokeDeadTokens(this.deviceTokenRepo, result);
    } catch (err) {
      log('error', 'push fan-out failed', {
        user_id: cmd.userId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
