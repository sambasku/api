import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import { collectMessages } from '@/shared/errors/error-chain';
import type {
  InboxNotificationType,
  NotificationActionKind,
  NotificationTargetKind,
} from '../../domain/entities/notification.entity';
import { inboxCopyFor } from '../../domain/entities/notification.entity';
import type { NotificationRepository } from '../../domain/repositories/notification.repository';
import type { UserBlockRepository } from '@/modules/user-block/domain/repositories/user-block.repository';

export interface RecordInboxNotificationCommand {
  userId: string;
  type: InboxNotificationType;
  targetKind: NotificationTargetKind;
  targetId: string;
  /** Menimpa salinan bawaan, misalnya menyertakan nama aktor. */
  title?: string;
  /** Menimpa salinan bawaan, misalnya menyertakan lemma. */
  body?: string;
  /** Tipe body eksplisit: plain | html | md | webview. Default dari inboxCopyFor(type). */
  bodyType?: 'plain' | 'html' | 'md' | 'webview';
  /** Takedown ulang pada kata yang sama: tulis ulang dan tandai belum dibaca. */
  refreshOnConflict?: boolean;
  /** Pelaku aksi; jika sama dengan userId, notifikasi diri sendiri dilewati. */
  actorId?: string;
  /** CTA tap (#19). */
  actionKind?: NotificationActionKind | null;
  actionValue?: string | null;
}

function logError(obj: Record<string, unknown>, msg: string) {
  console.error(JSON.stringify({ level: 'error', time: new Date().toISOString(), msg, ...obj }));
}

// Tulis baris inbox setelah keputusan review. Best-effort: gagal insert
// tidak menggagalkan approve/reject (preseden NotifyUserUseCase / FCM).
// Anonim dan pengimpor CSV tidak punya inbox (user sistem).
export class RecordInboxNotificationUseCase {
  constructor(
    private readonly notificationRepo: NotificationRepository,
    private readonly userBlocks?: Pick<UserBlockRepository, 'isBlocked'>,
  ) {}

  async execute(cmd: RecordInboxNotificationCommand): Promise<void> {
    if (
      !cmd.userId ||
      cmd.userId === ANONIM_USER_ID ||
      cmd.userId === CSV_IMPORTER_USER_ID
    ) {
      return;
    }
    // Aksi sendiri → tidak perlu notifikasi (mis. verifikator menyetujui kontribusi sendiri)
    if (cmd.actorId && cmd.actorId === cmd.userId) return;
    // Penerima memblokir actor → diam (satu arah)
    if (
      cmd.actorId &&
      this.userBlocks &&
      (await this.userBlocks.isBlocked(cmd.userId, cmd.actorId))
    ) {
      return;
    }

    const copy = inboxCopyFor(cmd.type);
    const input = {
      userId: cmd.userId,
      type: cmd.type,
      title: cmd.title?.trim() ? cmd.title.trim() : copy.title,
      body: cmd.body?.trim() ? cmd.body.trim() : copy.body,
      bodyType: cmd.bodyType ?? copy.bodyType,
      targetKind: cmd.targetKind,
      targetId: cmd.targetId,
      actionKind: cmd.actionKind ?? null,
      actionValue: cmd.actionValue ?? null,
    };
    try {
      if (cmd.refreshOnConflict) {
        await this.notificationRepo.upsertUnread(input);
      } else {
        await this.notificationRepo.create(input);
      }
    } catch (err) {
      // Drizzle bungkus driver error jadi "Failed query: ..."; sebab SQLite
      // (FK / ON CONFLICT mismatch / BLOCKED) ada di rantai cause.
      logError(
        {
          user_id: cmd.userId,
          type: cmd.type,
          target_id: cmd.targetId,
          error: collectMessages(err).join(' | '),
        },
        'inbox notification insert failed',
      );
    }
  }

  /**
   * Insert idempotent (ON CONFLICT DO NOTHING). Return true hanya bila baris
   * baru benar-benar tertulis; false bila sudah ada, dilewati, atau gagal.
   * Dipakai caller yang mau push hanya sekali per kejadian (mis. clap #345).
   */
  async executeIfNew(cmd: RecordInboxNotificationCommand): Promise<boolean> {
    if (
      !cmd.userId ||
      cmd.userId === ANONIM_USER_ID ||
      cmd.userId === CSV_IMPORTER_USER_ID
    ) {
      return false;
    }
    if (cmd.actorId && cmd.actorId === cmd.userId) return false;
    if (
      cmd.actorId &&
      this.userBlocks &&
      (await this.userBlocks.isBlocked(cmd.userId, cmd.actorId))
    ) {
      return false;
    }

    const copy = inboxCopyFor(cmd.type);
    try {
      const inserted = await this.notificationRepo.createMany([
        {
          userId: cmd.userId,
          type: cmd.type,
          title: cmd.title?.trim() ? cmd.title.trim() : copy.title,
          body: cmd.body?.trim() ? cmd.body.trim() : copy.body,
          bodyType: cmd.bodyType ?? copy.bodyType,
          targetKind: cmd.targetKind,
          targetId: cmd.targetId,
          actionKind: cmd.actionKind ?? null,
          actionValue: cmd.actionValue ?? null,
        },
      ]);
      return inserted > 0;
    } catch (err) {
      logError(
        {
          user_id: cmd.userId,
          type: cmd.type,
          target_id: cmd.targetId,
          error: collectMessages(err).join(' | '),
        },
        'inbox notification insert failed',
      );
      return false;
    }
  }

  /**
   * Versi batch dari execute() untuk jalur award scan: satu INSERT
   * multi-baris (createMany) = 1 subrequest, bukan 1 per penerima.
   * Aksi sendiri tidak relevan di sini (tidak ada actor). Best-effort
   * sama seperti execute().
   */
  async executeBatch(
    cmds: Array<Omit<RecordInboxNotificationCommand, 'actorId' | 'refreshOnConflict'>>,
  ): Promise<void> {
    const inputs = cmds
      .filter(
        (cmd) =>
          !!cmd.userId &&
          cmd.userId !== ANONIM_USER_ID &&
          cmd.userId !== CSV_IMPORTER_USER_ID,
      )
      .map((cmd) => {
        const copy = inboxCopyFor(cmd.type);
        return {
          userId: cmd.userId,
          type: cmd.type,
          title: cmd.title?.trim() ? cmd.title.trim() : copy.title,
          body: cmd.body?.trim() ? cmd.body.trim() : copy.body,
          bodyType: cmd.bodyType ?? copy.bodyType,
          targetKind: cmd.targetKind,
          targetId: cmd.targetId,
          actionKind: cmd.actionKind ?? null,
          actionValue: cmd.actionValue ?? null,
        };
      });
    if (inputs.length === 0) return;
    try {
      await this.notificationRepo.createMany(inputs);
    } catch (err) {
      logError(
        {
          count: inputs.length,
          error: collectMessages(err).join(' | '),
        },
        'inbox notification batch insert failed',
      );
    }
  }
}
