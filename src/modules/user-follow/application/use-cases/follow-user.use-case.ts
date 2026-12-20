import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { isSystemUserId } from '@/shared/constants/system-users';
import { BadRequestError, ForbiddenError } from '@/shared/errors/app-error';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';
import type { UserFollow } from '../../domain/entities/user-follow.entity';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import { resolveFollowUser } from '../resolve-follow-user';

export type FollowUserResult = {
  follow: UserFollow;
  created: boolean;
  username: string;
};

export interface FollowUserNotifyDeps {
  inbox: RecordInboxNotificationUseCase;
  push: NotifyUserUseCase;
  users: Pick<UserRepository, 'findById'>;
}

export class FollowUserUseCase {
  constructor(
    private readonly follows: UserFollowRepository,
    private readonly users: UserRepository,
    private readonly blocks: Pick<UserBlockRepository, 'isBlockedEitherWay'>,
    private readonly notify?: FollowUserNotifyDeps,
  ) {}

  async execute(actorId: string, username: string): Promise<FollowUserResult> {
    if (!actorId || actorId === ANONIM_USER_ID) {
      throw new ForbiddenError('LOGIN_REQUIRED', 'Masuk dulu ya untuk mengikuti');
    }

    const target = await resolveFollowUser(this.users, username);
    if (target.id === actorId) {
      throw new BadRequestError(
        'CANNOT_FOLLOW_SELF',
        'Kamu tidak bisa mengikuti akun sendiri',
      );
    }
    if (isSystemUserId(target.id)) {
      throw new BadRequestError(
        'CANNOT_FOLLOW_SYSTEM',
        'Akun sistem tidak bisa diikuti',
      );
    }
    if (await this.blocks.isBlockedEitherWay(actorId, target.id)) {
      throw new ForbiddenError(
        'USER_BLOCKED',
        'Kamu tidak bisa mengikuti pengguna ini',
      );
    }

    const result = await this.follows.create(actorId, target.id);
    if (result.created) {
      await this.notifyFollowee({
        followerId: actorId,
        followeeId: target.id,
      });
    }

    return { ...result, username: target.username };
  }

  /**
   * Inbox + push ke followee. Gagal kirim tidak membatalkan follow.
   */
  private async notifyFollowee(input: {
    followerId: string;
    followeeId: string;
  }): Promise<void> {
    const notify = this.notify;
    if (!notify || (!notify.inbox && !notify.push)) return;

    try {
      const actor = await notify.users.findById(input.followerId);
      const actorName =
        actor?.displayName?.trim() || actor?.username?.trim() || 'Seseorang';
      const followerUsername = actor?.username?.trim().toLowerCase() ?? '';
      if (!followerUsername) return;

      const title = 'Pengikut baru';
      const body = `${actorName} mengikuti kamu.`;

      if (notify.inbox) {
        await notify.inbox.execute({
          userId: input.followeeId,
          type: 'user_followed',
          targetKind: 'user',
          targetId: input.followerId,
          actorId: input.followerId,
          title,
          body,
          actionKind: 'user',
          actionValue: followerUsername,
          refreshOnConflict: true,
        });
      }
      if (notify.push) {
        await notify.push.execute({
          userId: input.followeeId,
          actorId: input.followerId,
          title,
          body,
          data: {
            type: 'user_followed',
            target_kind: 'user',
            target_id: input.followerId,
            action_kind: 'user',
            action_value: followerUsername,
            title,
            body,
          },
        });
      }
    } catch {
      // Best-effort.
    }
  }
}