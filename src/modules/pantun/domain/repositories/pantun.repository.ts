import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';
import type {
  NewPantun,
  NewPantunReply,
  Pantun,
  PantunListFilter,
  PantunReply,
  PantunReplyRevision,
} from '../entities/pantun.entity';

/** Hasil pencarian: pantun pembuka atau balasan (balasan bawa parentId). */
export type PantunSearchHit =
  | { kind: 'pantun'; pantun: Pantun }
  | { kind: 'reply'; reply: PantunReply };

export interface PantunRepository {
  create(input: NewPantun): Promise<Pantun>;
  findById(id: string): Promise<Pantun | null>;
  list(filter: PantunListFilter): Promise<CursorPage<Pantun>>;
  /** Cari isi 4 baris pantun published (induk + balasan), urut skor FTS. */
  searchPublished(q: string, limit: number, viewerId?: string | null): Promise<PantunSearchHit[]>;
  createReply(input: NewPantunReply): Promise<PantunReply>;
  findReplyById(id: string): Promise<PantunReply | null>;
  /** [viewerId] terisi = sembunyikan balasan dari user yang diblokir viewer. */
  listReplies(parentId: string, viewerId?: string | null): Promise<PantunReply[]>;
  /** User unik yang pernah membalas pantun published (peserta thread). */
  listDistinctReplierUserIds(parentId: string): Promise<string[]>;
  markReplyDeletedByAuthor(id: string, actorId: string): Promise<boolean>;
  updateReplyWithRevision(input: {
    replyId: string;
    editorId: string;
    rhymeScheme: PantunReply['rhymeScheme'];
    lines: string[];
    previousRhymeScheme: PantunReply['rhymeScheme'];
    previousLines: string[];
  }): Promise<PantunReply | null>;
  listReplyRevisions(replyId: string): Promise<PantunReplyRevision[]>;
  /** Hapus pantun sendiri (soft: status deleted_by_author). */
  markDeletedByAuthor(id: string, actorId: string): Promise<boolean>;
  takedownReply(id: string, actorId: string): Promise<boolean>;
  takedown(id: string, actorId: string): Promise<Pantun | null>;
}
