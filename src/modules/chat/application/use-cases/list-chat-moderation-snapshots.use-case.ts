import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type {
  ChatRepository,
  ListChatModerationSnapshotsResult,
} from '../../domain/repositories/chat.repository';

export interface ListChatModerationSnapshotsCommand {
  actorId: string;
  limit?: number;
  beforeId?: string;
  requestId?: string | null;
}

/**
 * Daftar pesan chat terhapus beserta isinya, terbaru dulu (admin/root).
 * Setiap halaman dicatat di audit karena isi pesan ikut terbaca.
 */
export class ListChatModerationSnapshotsUseCase {
  constructor(
    private readonly repo: ChatRepository,
    private readonly auditRepo: AuditLogRepository,
  ) {}

  async execute(
    cmd: ListChatModerationSnapshotsCommand,
  ): Promise<ListChatModerationSnapshotsResult> {
    const page = await this.repo.listModerationSnapshots({
      limit: cmd.limit ?? 20,
      beforeId: cmd.beforeId,
    });
    await this.auditRepo.record({
      userId: cmd.actorId,
      action: 'chat.moderation_snapshot.list',
      entityType: 'chat_message',
      // Daftar, bukan satu entitas: '*' menandai akses massal.
      entityId: '*',
      newData: {
        before_id: cmd.beforeId ?? null,
        count: page.items.length,
      },
      requestId: cmd.requestId ?? null,
    });
    return page;
  }
}
