import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type {
  TuturAdatEntry,
  TuturAdatPayload,
  TuturAdatCategory,
} from '../../domain/entities/tutur-adat.entity';
import type {
  TuturAdatEntryListFilter,
  TuturAdatRepository,
} from '../../domain/repositories/tutur-adat.repository';
import {
  extractImageUrls,
  isAllowedImageUrl,
  slugifyTuturAdat,
  stripMarkdown,
} from '../utils/tutur-adat.utils';
import type { CursorPage } from '@/modules/word/domain/repositories/word.repository';

export interface CreateEntryInput {
  slug?: string;
  title: string;
  bodyMd: string;
  categoryId: string;
  tags: string[];
  createdBy: string;
  status: 'draft' | 'published';
  requestId?: string | null;
}

export interface UpdateEntryInput {
  title: string;
  bodyMd: string;
  categoryId: string;
  tags: string[];
  editorId: string;
  changeNote?: string | null;
  contributionId?: string | null;
  requestId?: string | null;
}

/** Validasi payload entri (dipakai create admin + approve usulan). */
export function validateTuturAdatPayload(payload: TuturAdatPayload): void {
  for (const url of extractImageUrls(payload.body_md)) {
    if (!isAllowedImageUrl(url)) {
      throw new BadRequestError(
        'IMAGE_URL_NOT_ALLOWED',
        'Ada gambar di isi entri yang berasal dari luar. Unggah lewat tombol unggah gambar.',
        [{ field: 'body_md', message: 'Ada URL gambar yang tidak didukung' }],
      );
    }
  }
}

/** Slug unik: kandidat base-2..20 dicek satu query IN; fallback timestamp. */
async function uniqueSlug(
  repo: TuturAdatRepository,
  title: string,
  explicit?: string,
): Promise<string> {
  const base = slugifyTuturAdat(explicit?.trim() || title);
  const candidates = [base];
  for (let i = 2; i <= 20; i++) candidates.push(`${base}-${i}`);
  const taken = await repo.findExistingSlugs(candidates);
  for (const slug of candidates) {
    if (!taken.has(slug)) return slug;
  }
  return `${base}-${Date.now()}`;
}

export class ListEntriesUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(
    filter: TuturAdatEntryListFilter,
  ): Promise<CursorPage<TuturAdatEntry>> {
    return this.repo.list({ ...filter, status: 'published' });
  }
}

export class GetEntryBySlugUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(slug: string): Promise<TuturAdatEntry> {
    const entry = await this.repo.findBySlug(slug);
    if (!entry || entry.status !== 'published') {
      throw new NotFoundError(
        'TUTUR_ADAT_NOT_FOUND',
        'Entri tidak ditemukan atau sudah tidak tayang',
      );
    }
    return entry;
  }
}

export class ListTuturAdatCategoriesUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(): Promise<TuturAdatCategory[]> {
    return this.repo.listCategories();
  }
}

export class CreateEntryUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly activityEvents: RecordActivityEventUseCase | undefined = undefined,
  ) {}

  async execute(input: CreateEntryInput): Promise<TuturAdatEntry> {
    validateTuturAdatPayload({
      title: input.title,
      body_md: input.bodyMd,
      category_id: input.categoryId,
      tags: input.tags,
    });
    const categories = await this.repo.listCategories();
    if (!categories.some((c) => c.id === input.categoryId && c.status === 'published')) {
      throw new BadRequestError(
        'CATEGORY_NOT_FOUND',
        'Kategori entri tidak ditemukan',
        [{ field: 'category_id', message: 'Pilih kategori yang valid' }],
      );
    }
    const slug = await uniqueSlug(this.repo, input.title, input.slug);
    const created = await this.repo.create({
      slug,
      title: input.title,
      bodyMd: input.bodyMd,
      bodyText: stripMarkdown(input.bodyMd),
      categoryId: input.categoryId,
      tags: input.tags,
      createdBy: input.createdBy,
      status: input.status,
    });
    await this.auditRepo.record({
      userId: input.createdBy,
      action: 'create',
      entityType: 'tutur_adat_entry',
      entityId: created.id,
      newData: { slug: created.slug, title: created.title, status: created.status },
      requestId: input.requestId ?? null,
    });
    if (created.status === 'published') {
      await this.activityEvents?.safe({
        kind: 'tutur_adat_published',
        actorId: created.createdBy,
        targetId: created.id,
        dedupeKey: `tutur_adat:${created.id}`,
        payload: `"${created.title}" sudah tayang`,
      });
    }
    return created;
  }
}

export class UpdateEntryUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
  ) {}

  async execute(entryId: string, input: UpdateEntryInput): Promise<TuturAdatEntry> {
    const existing = await this.repo.findById(entryId);
    if (!existing) {
      throw new NotFoundError('TUTUR_ADAT_NOT_FOUND', 'Entri tidak ditemukan');
    }
    if (existing.status === 'published') {
      validateTuturAdatPayload({
        title: input.title,
        body_md: input.bodyMd,
        category_id: input.categoryId,
        tags: input.tags,
      });
    }
    const categories = await this.repo.listCategories();
    if (!categories.some((c) => c.id === input.categoryId && c.status === 'published')) {
      throw new BadRequestError(
        'CATEGORY_NOT_FOUND',
        'Kategori entri tidak ditemukan',
        [{ field: 'category_id', message: 'Pilih kategori yang valid' }],
      );
    }

    const unchanged =
      existing.title === input.title &&
      existing.bodyMd === input.bodyMd &&
      existing.categoryId === input.categoryId &&
      JSON.stringify([...existing.tags].sort()) ===
        JSON.stringify([...input.tags].sort());
    if (unchanged) {
      // Edit tanpa perubahan tidak menulis revisi.
      return existing;
    }

    const updated = await this.repo.updateWithRevision({
      id: entryId,
      patch: {
        title: input.title,
        bodyMd: input.bodyMd,
        bodyText: stripMarkdown(input.bodyMd),
        categoryId: input.categoryId,
        tags: input.tags,
      },
      revision: {
        entryId,
        editorId: input.editorId,
        contributionId: input.contributionId ?? null,
        previous: {
          title: existing.title,
          bodyMd: existing.bodyMd,
          categoryId: existing.categoryId,
          tags: existing.tags,
        },
        changeNote: input.changeNote ?? null,
      },
    });
    if (!updated) {
      throw new NotFoundError('TUTUR_ADAT_NOT_FOUND', 'Entri tidak ditemukan');
    }
    const tagsAudit = (tags: string[]) =>
      [...tags].sort().join(', ') || null;
    await this.auditRepo.record({
      userId: input.editorId,
      action: 'update',
      entityType: 'tutur_adat_entry',
      entityId: entryId,
      oldData: {
        title: existing.title,
        body_md_len: existing.bodyMd.length,
        category_id: existing.categoryId,
        tags: tagsAudit(existing.tags),
      },
      newData: {
        title: updated.title,
        body_md_len: updated.bodyMd.length,
        category_id: updated.categoryId,
        tags: tagsAudit(updated.tags),
      },
      requestId: input.requestId ?? null,
      sourceContributionId: input.contributionId ?? null,
    });
    return updated;
  }
}

export class RestoreEntryRevisionUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
  ) {}

  async execute(
    entryId: string,
    revisionId: string,
    editorId: string,
    requestId?: string | null,
  ): Promise<TuturAdatEntry> {
    const revision = await this.repo.findRevision(entryId, revisionId);
    if (!revision) {
      throw new NotFoundError(
        'TUTUR_ADAT_REVISION_NOT_FOUND',
        'Versi entri tidak ditemukan',
      );
    }
    const updater = new UpdateEntryUseCase(this.repo, this.auditRepo);
    return updater.execute(entryId, {
      title: revision.title,
      bodyMd: revision.bodyMd,
      categoryId: revision.categoryId,
      tags: revision.tags,
      editorId,
      changeNote: `Pulihkan versi ${revision.createdAt.toISOString()}`,
      requestId: requestId ?? null,
    });
  }
}

export class ListEntryRevisionsUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(entryId: string) {
    const entry = await this.repo.findById(entryId);
    if (!entry) {
      throw new NotFoundError('TUTUR_ADAT_NOT_FOUND', 'Entri tidak ditemukan');
    }
    return this.repo.listRevisions(entryId);
  }
}

/** Set clap 0..50. Tidak menulis activity event (sama Ensiklopedia). */
export class SetTuturAdatClapCountUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}

  async execute(
    userId: string,
    entryId: string,
    count: number,
  ): Promise<{ count: number; clap_total: number }> {
    const exists = await this.repo.entryTargetExists(entryId);
    if (!exists) {
      throw new NotFoundError('TUTUR_ADAT_NOT_FOUND', 'Entri tidak ditemukan');
    }
    // ponytail: tanpa inbox/push dulu (butuh type notif baru); clap core cukup.
    const safe = Math.min(50, Math.max(0, Math.floor(count)));
    const result = await this.repo.setClapCount(userId, entryId, safe);
    return { count: result.myCount, clap_total: result.clapTotal };
  }
}

export class SetEntryStatusUseCase {
  constructor(
    private readonly repo: TuturAdatRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly activityEvents: RecordActivityEventUseCase | undefined = undefined,
  ) {}

  async execute(
    entryId: string,
    status: 'draft' | 'published' | 'archived',
    actorId: string,
    requestId?: string | null,
  ): Promise<TuturAdatEntry> {
    const existing = await this.repo.findById(entryId);
    if (!existing) {
      throw new NotFoundError('TUTUR_ADAT_NOT_FOUND', 'Entri tidak ditemukan');
    }
    const updated = await this.repo.setStatus(entryId, status, actorId);
    if (!updated) {
      throw new NotFoundError('TUTUR_ADAT_NOT_FOUND', 'Entri tidak ditemukan');
    }
    await this.auditRepo.record({
      userId: actorId,
      action: `status:${status}`,
      entityType: 'tutur_adat_entry',
      entityId: entryId,
      oldData: { status: existing.status },
      newData: { status },
      requestId: requestId ?? null,
    });
    if (status === 'published' && existing.status !== 'published') {
      await this.activityEvents?.safe({
        kind: 'tutur_adat_published',
        actorId: updated.createdBy,
        targetId: updated.id,
        dedupeKey: `tutur_adat:${updated.id}`,
        payload: `"${updated.title}" sudah tayang`,
      });
    }
    return updated;
  }
}

export class SearchEntriesUseCase {
  constructor(private readonly repo: TuturAdatRepository) {}
  async execute(q: string, limit: number): Promise<TuturAdatEntry[]> {
    return this.repo.searchPublished(q, limit);
  }
}

export { ConflictError };
