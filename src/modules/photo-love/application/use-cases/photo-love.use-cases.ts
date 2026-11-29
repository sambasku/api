import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { WordCommentPushCooldownGate } from '@/modules/notification/application/use-cases/word-comment-push-cooldown-gate';
import {
  photoNotificationActionValue,
} from '@/modules/photo-comment/application/use-cases/photo-comment.use-cases';
import type {
  PhotoCommentKind,
  ResolvedPhoto,
} from '@/modules/photo-comment/domain/entities/photo-comment.entity';
import type { PhotoResolver } from '@/modules/photo-comment/domain/repositories/photo-comment.repository';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { NotFoundError } from '@/shared/errors/app-error';
import type { PhotoLoveRepository } from '../../domain/repositories/photo-love.repository';

const PHOTO_LOVE_TITLE = 'Foto kamu mendapat love';

export interface PhotoLoveState {
  count: number;
  loved_by_me: boolean;
}

export interface PhotoLoveNotifyDeps {
  inbox?: RecordInboxNotificationUseCase;
  notifyUser?: NotifyUserUseCase;
  userRepo?: UserRepository;
  pushCooldown?: WordCommentPushCooldownGate;
}

function loveDedupeKey(
  userId: string,
  kind: PhotoCommentKind,
  ref: string,
): string {
  return `photo_love:${userId}:${kind}:${ref}`;
}

function loveTargetId(kind: PhotoCommentKind, ref: string): string {
  return `${kind}:${ref}`;
}

async function requirePhoto(
  photos: PhotoResolver,
  kind: PhotoCommentKind,
  ref: string,
): Promise<ResolvedPhoto> {
  const photo = await photos.resolve(kind, ref);
  if (!photo) {
    throw new NotFoundError(
      'PHOTO_NOT_FOUND',
      'Foto tidak ditemukan atau sudah tidak tayang',
    );
  }
  return photo;
}

export class PutPhotoLoveUseCase {
  constructor(
    private readonly repo: PhotoLoveRepository,
    private readonly photos: PhotoResolver,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly notify: PhotoLoveNotifyDeps = {},
  ) {}

  async execute(input: {
    kind: PhotoCommentKind;
    ref: string;
    userId: string;
  }): Promise<PhotoLoveState> {
    await assertCanContribute(input.userId);
    const photo = await requirePhoto(this.photos, input.kind, input.ref);
    const { created } = await this.repo.putLove({
      userId: input.userId,
      photoKind: photo.kind,
      photoRef: photo.ref,
    });
    if (created) {
      // Unlove sebelumnya hide event; insert ulang (dedupe sama) tampilkan lagi.
      await this.activityEvents?.safe({
        kind: 'photo_loved',
        actorId: input.userId,
        targetId: loveTargetId(photo.kind, photo.ref),
        dedupeKey: loveDedupeKey(input.userId, photo.kind, photo.ref),
        payload: `Menyukai foto di "${photo.hostLabel}"`,
        hidden: false,
      });
      await this.notifyUploader({
        photo,
        actorId: input.userId,
      });
    }
    const count = await this.repo.countByPhoto(photo.kind, photo.ref);
    return { count, loved_by_me: true };
  }

  private async notifyUploader(input: {
    photo: ResolvedPhoto;
    actorId: string;
  }): Promise<void> {
    const { inbox, notifyUser, userRepo, pushCooldown } = this.notify;
    if (!inbox && !notifyUser) return;
    const uploader = input.photo.uploaderId;
    if (!uploader || uploader === input.actorId) return;

    try {
      let actorName = 'Seseorang';
      if (userRepo) {
        const actor = await userRepo.findById(input.actorId);
        if (actor) actorName = actor.displayName?.trim() || actor.username;
      }
      const title = PHOTO_LOVE_TITLE;
      const body = `${actorName} menyukai fotomu di "${input.photo.hostLabel}"`;
      const actionValue = photoNotificationActionValue(input.photo);
      if (inbox) {
        await inbox.execute({
          userId: uploader,
          type: 'photo_love',
          targetKind: 'photo',
          targetId: input.photo.ref,
          actorId: input.actorId,
          title,
          body,
          refreshOnConflict: true,
          actionKind: 'photo',
          actionValue,
        });
      }
      if (notifyUser) {
        const maySend = !pushCooldown || (await pushCooldown.maySend(uploader));
        if (maySend) {
          await notifyUser.execute({
            userId: uploader,
            title,
            body,
            actorId: input.actorId,
            data: {
              type: 'photo_love',
              target_kind: 'photo',
              target_id: input.photo.ref,
              action_kind: 'photo',
              action_value: actionValue,
            },
          });
          await pushCooldown?.touchAfterSend(uploader);
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'photo love notify failed',
          photo_kind: input.photo.kind,
          photo_ref: input.photo.ref,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}

export class DeletePhotoLoveUseCase {
  constructor(
    private readonly repo: PhotoLoveRepository,
    private readonly photos: PhotoResolver,
    private readonly activityEvents?: RecordActivityEventUseCase,
  ) {}

  async execute(input: {
    kind: PhotoCommentKind;
    ref: string;
    userId: string;
  }): Promise<PhotoLoveState> {
    await assertCanContribute(input.userId);
    const photo = await requirePhoto(this.photos, input.kind, input.ref);
    const removed = await this.repo.deleteLove(
      input.userId,
      photo.kind,
      photo.ref,
    );
    if (removed) {
      await this.activityEvents?.safe({
        kind: 'photo_loved',
        actorId: input.userId,
        targetId: loveTargetId(photo.kind, photo.ref),
        dedupeKey: loveDedupeKey(input.userId, photo.kind, photo.ref),
        hidden: true,
      });
    }
    const count = await this.repo.countByPhoto(photo.kind, photo.ref);
    return { count, loved_by_me: false };
  }
}

export class GetPhotoLoveUseCase {
  constructor(
    private readonly repo: PhotoLoveRepository,
    private readonly photos: PhotoResolver,
  ) {}

  async execute(input: {
    kind: PhotoCommentKind;
    ref: string;
    userId?: string | null;
  }): Promise<PhotoLoveState> {
    const photo = await requirePhoto(this.photos, input.kind, input.ref);
    const count = await this.repo.countByPhoto(photo.kind, photo.ref);
    const loved_by_me = input.userId
      ? await this.repo.hasLove(input.userId, photo.kind, photo.ref)
      : false;
    return { count, loved_by_me };
  }
}

export class LoveCountsUseCase {
  constructor(private readonly repo: PhotoLoveRepository) {}

  /** Tanpa resolve per-foto (hemat). Ref tak dikenal = count 0. */
  async execute(input: {
    kind: PhotoCommentKind;
    refs: string[];
    userId?: string | null;
  }): Promise<{
    counts: Record<string, number>;
    loved_by_me: Record<string, boolean>;
  }> {
    const counts = await this.repo.countByPhotos(input.kind, input.refs);
    const loved_by_me: Record<string, boolean> = {};
    for (const r of input.refs) loved_by_me[r] = false;
    if (input.userId) {
      const loved = await this.repo.listLovedRefs(
        input.userId,
        input.kind,
        input.refs,
      );
      for (const r of loved) loved_by_me[r] = true;
    }
    return { counts, loved_by_me };
  }
}
