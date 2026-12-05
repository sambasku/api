import type { Context } from 'hono';
import { ForbiddenError, UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import type {
  TuturAdatEntry,
  TuturAdatComment,
  TuturAdatContribution,
  TuturAdatEntryRevision,
} from '../../domain/entities/tutur-adat.entity';
import type { TuturAdatRepository } from '../../domain/repositories/tutur-adat.repository';
import type {
  CreateEntryUseCase,
  GetEntryBySlugUseCase,
  ListEntriesUseCase,
  ListEntryRevisionsUseCase,
  ListTuturAdatCategoriesUseCase,
  RestoreEntryRevisionUseCase,
  SearchEntriesUseCase,
  SetEntryStatusUseCase,
  SetTuturAdatClapCountUseCase,
  UpdateEntryUseCase,
} from '../../application/use-cases/entry.use-cases';
import type {
  CreateTuturAdatCommentUseCase,
  DeleteTuturAdatCommentUseCase,
  ListMyTuturAdatContributionsUseCase,
  ListTuturAdatCommentsUseCase,
  ListTuturAdatContributionsUseCase,
  ReviewTuturAdatContributionUseCase,
  SubmitTuturAdatContributionUseCase,
  TakedownTuturAdatCommentUseCase,
  UpdateTuturAdatCommentUseCase,
  UpdateTuturAdatContributionUseCase,
} from '../../application/use-cases/tutur-adat-contribution.use-cases';
import type { TuturAdatReportUseCases } from '../../application/use-cases/tutur-adat-report.use-cases';
import type {
  ListEntriesQuery,
  SearchEntriesQuery,
  SubmitContributionBody,
} from './validators/tutur-adat.validator';

function isVerifierPlus(user: AuthUser): boolean {
  return ['verifier', 'admin', 'root'].includes(user.role);
}

function authorWire(entry: TuturAdatEntry) {
  return {
    user_id: entry.createdBy,
    username: entry.authorUsername,
    display_name: entry.authorDisplayName,
    avatar_url: entry.authorAvatarUrl,
    is_verifier: Boolean(
      entry.authorRole &&
        ['verifier', 'admin', 'root'].includes(entry.authorRole),
    ),
  };
}

function toEntryListItem(entry: TuturAdatEntry) {
  return {
    id: entry.id,
    slug: entry.slug,
    title: entry.title,
    category_id: entry.categoryId,
    category: entry.categoryName
      ? { id: entry.categoryId, name: entry.categoryName }
      : null,
    tags: entry.tags,
    author: authorWire(entry),
    status: entry.status,
    published_at: entry.publishedAt?.toISOString() ?? null,
    created_at: entry.createdAt.toISOString(),
    updated_at: entry.updatedAt?.toISOString() ?? null,
  };
}

function toEntryWire(
  entry: TuturAdatEntry,
  opts?: { clap_total?: number; my_clap_count?: number | null },
) {
  return {
    ...toEntryListItem(entry),
    body_md: entry.bodyMd,
    clap_total: opts?.clap_total ?? 0,
    my_clap_count: opts?.my_clap_count ?? null,
  };
}

function toRevisionWire(r: TuturAdatEntryRevision) {
  return {
    id: r.id,
    entry_id: r.entryId,
    editor_id: r.editorId,
    editor_username: r.editorUsername,
    contribution_id: r.contributionId,
    title: r.title,
    body_md: r.bodyMd,
    category_id: r.categoryId,
    tags: r.tags,
    change_note: r.changeNote,
    created_at: r.createdAt.toISOString(),
  };
}

function toCommentWire(comment: TuturAdatComment): Record<string, unknown> {
  return {
    id: comment.id,
    entry_id: comment.entryId,
    parent_id: comment.parentId,
    body: comment.body,
    image_url: comment.imageUrl,
    status: comment.status,
    is_edited: comment.isEdited,
    created_at: comment.createdAt.toISOString(),
    updated_at: comment.updatedAt?.toISOString() ?? null,
    author: {
      user_id: comment.userId,
      username: comment.username,
      display_name: comment.displayName,
      avatar_url: comment.avatarUrl,
      is_verifier: Boolean(
        comment.userRole &&
          ['verifier', 'admin', 'root'].includes(comment.userRole),
      ),
    },
    replies: comment.replies?.map(toCommentWire),
  };
}

function toContributionWire(item: TuturAdatContribution) {
  return {
    id: item.id,
    kind: item.kind,
    entry_id: item.entryId,
    entry_slug: item.entrySlug,
    entry_title: item.entryTitle,
    payload: item.payload,
    status: item.status,
    result_entry_id: item.resultEntryId,
    revision_note: item.revisionNote,
    reject_reason_code: item.rejectReasonCode,
    reject_reason_text: item.rejectReasonText,
    created_at: item.createdAt.toISOString(),
    updated_at: item.updatedAt?.toISOString() ?? null,
    reviewed_at: item.reviewedAt?.toISOString() ?? null,
    user: {
      user_id: item.userId,
      username: item.username,
      display_name: item.displayName,
    },
  };
}

export interface TuturAdatControllerDeps {
  repo: TuturAdatRepository;
  listEntries: ListEntriesUseCase;
  getEntry: GetEntryBySlugUseCase;
  searchEntries: SearchEntriesUseCase;
  listCategories: ListTuturAdatCategoriesUseCase;
  createEntry: CreateEntryUseCase;
  updateEntry: UpdateEntryUseCase;
  setStatus: SetEntryStatusUseCase;
  listRevisions: ListEntryRevisionsUseCase;
  restoreRevision: RestoreEntryRevisionUseCase;
  setClapCount: SetTuturAdatClapCountUseCase;
  listComments: ListTuturAdatCommentsUseCase;
  createComment: CreateTuturAdatCommentUseCase;
  updateComment: UpdateTuturAdatCommentUseCase;
  deleteComment: DeleteTuturAdatCommentUseCase;
  takedownComment: TakedownTuturAdatCommentUseCase;
  submitContribution: SubmitTuturAdatContributionUseCase;
  resubmitContribution: UpdateTuturAdatContributionUseCase;
  listMyContributions: ListMyTuturAdatContributionsUseCase;
  listContributions: ListTuturAdatContributionsUseCase;
  reviewContribution: ReviewTuturAdatContributionUseCase;
  reports: TuturAdatReportUseCases;
}

export class TuturAdatController {
  constructor(private readonly deps: TuturAdatControllerDeps) {}

  private requireUser(c: Context<{ Variables: AppVariables }>): AuthUser {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    return user;
  }

  private requireVerifier(c: Context<{ Variables: AppVariables }>): AuthUser {
    const user = this.requireUser(c);
    if (!isVerifierPlus(user)) {
      throw new ForbiddenError(
        'FORBIDDEN',
        'Hanya verifikator yang boleh melakukan aksi ini',
      );
    }
    return user;
  }

  async list(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as ListEntriesQuery;
    const page = await this.deps.listEntries.execute({
      categoryId: q.category_id,
      tags: q.tag,
      q: q.q,
      cursor: q.cursor,
      limit: q.limit,
    });
    return c.json({
      success: true as const,
      data: {
        items: page.items.map(toEntryListItem),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async search(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as SearchEntriesQuery;
    const items = await this.deps.searchEntries.execute(q.q, q.limit);
    return c.json({
      success: true as const,
      data: { items: items.map(toEntryListItem) },
    });
  }

  async detail(c: Context<{ Variables: AppVariables }>) {
    const { slug } = c.req.valid('param' as never) as { slug: string };
    const entry = await this.deps.getEntry.execute(slug);
    const user = c.get('user');
    const [clapTotal, myClapCount] = await Promise.all([
      this.deps.repo.sumClapTotal(entry.id),
      user
        ? this.deps.repo.getUserClapCount(user.user_id, entry.id)
        : Promise.resolve(null),
    ]);
    return c.json({
      success: true as const,
      data: toEntryWire(entry, {
        clap_total: clapTotal,
        my_clap_count: user ? myClapCount : null,
      }),
    });
  }

  async setClaps(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as { count: number };
    const data = await this.deps.setClapCount.execute(
      user.user_id,
      id,
      body.count,
    );
    return c.json({ success: true as const, data });
  }

  async listCategories(c: Context<{ Variables: AppVariables }>) {
    const items = await this.deps.listCategories.execute();
    return c.json({
      success: true as const,
      data: {
        items: items.map((cat) => ({
          id: cat.id,
          name: cat.name,
          sort_order: cat.sortOrder,
        })),
      },
    });
  }

  async listTags(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as { q?: string; limit: number };
    const items = await this.deps.repo.listTags(q.q, q.limit);
    return c.json({
      success: true as const,
      data: {
        items: items.map((tag) => ({
          id: tag.id,
          slug: tag.slug,
          name: tag.name,
        })),
      },
    });
  }

  async listComments(c: Context<{ Variables: AppVariables }>) {
    const { id } = c.req.valid('param' as never) as { id: string };
    const q = c.req.valid('query' as never) as {
      cursor?: string;
      limit: number;
    };
    const viewer = c.get('user');
    const page = await this.deps.listComments.execute(
      id,
      q.cursor,
      q.limit,
      viewer?.user_id ?? null,
    );
    return c.json({
      success: true as const,
      data: {
        items: page.items.map(toCommentWire),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async createComment(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      body: string;
      parent_id?: string | null;
      image_url?: string | null;
    };
    const created = await this.deps.createComment.execute({
      entryId: id,
      parentId: body.parent_id,
      userId: user.user_id,
      body: body.body,
      imageUrl: body.image_url,
      requestId: c.get('requestId'),
    });
    return c.json({ success: true as const, data: toCommentWire(created) }, 201);
  }

  async updateComment(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as { body: string };
    const updated = await this.deps.updateComment.execute({
      commentId: id,
      userId: user.user_id,
      body: body.body,
      requestId: c.get('requestId'),
    });
    return c.json({ success: true as const, data: toCommentWire(updated) });
  }

  async deleteComment(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    await this.deps.deleteComment.execute(id, user.user_id);
    return c.json({ success: true as const, data: { deleted: true } });
  }

  async submitContribution(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const body = c.req.valid('json' as never) as SubmitContributionBody;

    // Verifikator+: create/update langsung, bypass antrean.
    if (isVerifierPlus(user) && body.kind === 'new') {
      const created = await this.deps.createEntry.execute({
        title: body.title,
        bodyMd: body.body_md,
        categoryId: body.category_id,
        tags: body.tags,
        createdBy: user.user_id,
        status: 'published',
        requestId: c.get('requestId'),
      });
      return c.json(
        {
          success: true as const,
          data: { published: true, entry: toEntryWire(created) },
        },
        201,
      );
    }
    if (isVerifierPlus(user) && body.kind === 'edit' && body.entry_id) {
      const entry =
        (await this.deps.repo.findById(body.entry_id)) ??
        (await this.deps.repo.findBySlug(body.entry_id));
      if (!entry) {
        return c.json(
          {
            success: false as const,
            error_code: 'TUTUR_ADAT_NOT_FOUND',
            message: 'Entri tidak ditemukan',
          },
          404,
        );
      }
      const updated = await this.deps.updateEntry.execute(entry.id, {
        title: body.title,
        bodyMd: body.body_md,
        categoryId: body.category_id,
        tags: body.tags,
        editorId: user.user_id,
        requestId: c.get('requestId'),
      });
      return c.json({
        success: true as const,
        data: { published: true, entry: toEntryWire(updated) },
      });
    }

    const created = await this.deps.submitContribution.execute({
      userId: user.user_id,
      kind: body.kind,
      entryId: body.entry_id ?? null,
      payload: {
        title: body.title,
        body_md: body.body_md,
        category_id: body.category_id,
        tags: body.tags,
      },
      requestId: c.get('requestId'),
    });
    return c.json(
      { success: true as const, data: toContributionWire(created) },
      201,
    );
  }

  async resubmitContribution(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      title: string;
      body_md: string;
      category_id: string;
      tags: string[];
    };
    const updated = await this.deps.resubmitContribution.execute({
      contributionId: id,
      userId: user.user_id,
      payload: {
        title: body.title,
        body_md: body.body_md,
        category_id: body.category_id,
        tags: body.tags,
      },
      requestId: c.get('requestId'),
    });
    return c.json({ success: true as const, data: toContributionWire(updated) });
  }

  async listMyContributions(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const q = (c.req.valid('query' as never) ?? {}) as {
      cursor?: string;
      limit?: number;
    };
    const page = await this.deps.listMyContributions.execute(
      user.user_id,
      q.cursor,
      q.limit ?? 20,
    );
    return c.json({
      success: true as const,
      data: {
        items: page.items.map(toContributionWire),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async submitReport(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireUser(c);
    const body = c.req.valid('json' as never) as {
      target_type: 'entry' | 'comment';
      target_id: string;
      reason_code: string;
      note?: string | null;
    };
    const created = await this.deps.reports.submit({
      userId: user.user_id,
      targetType: body.target_type,
      targetId: body.target_id,
      reasonCode: body.reason_code as never,
      note: body.note ?? null,
      requestId: c.get('requestId'),
    });
    return c.json(
      {
        success: true as const,
        data: {
          id: created.id,
          status: created.status,
          created_at: created.createdAt.toISOString(),
        },
      },
      201,
    );
  }

  // --- admin ---

  async adminListEntries(c: Context<{ Variables: AppVariables }>) {
    this.requireVerifier(c);
    const q = c.req.valid('query' as never) as {
      status?: 'draft' | 'published' | 'archived';
      category_id?: string;
      q?: string;
      cursor?: string;
      limit: number;
    };
    const page = await this.deps.repo.list({
      status: q.status === 'published' ? 'published' : undefined,
      categoryId: q.category_id,
      q: q.q,
      cursor: q.cursor,
      limit: q.limit,
    });
    // Admin list tanpa filter status published-only: bila status lain, filter client-side tipis.
    const items =
      q.status && q.status !== 'published'
        ? page.items.filter((item) => item.status === q.status)
        : page.items;
    return c.json({
      success: true as const,
      data: {
        items: items.map((entry) => toEntryWire(entry)),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async adminCreateEntry(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireVerifier(c);
    const body = c.req.valid('json' as never) as {
      slug?: string;
      title: string;
      body_md: string;
      category_id: string;
      tags: string[];
      status: 'draft' | 'published';
    };
    const created = await this.deps.createEntry.execute({
      slug: body.slug,
      title: body.title,
      bodyMd: body.body_md,
      categoryId: body.category_id,
      tags: body.tags,
      createdBy: user.user_id,
      status: body.status,
      requestId: c.get('requestId'),
    });
    return c.json({ success: true as const, data: toEntryWire(created) }, 201);
  }

  async adminUpdateEntry(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireVerifier(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      title: string;
      body_md: string;
      category_id: string;
      tags: string[];
      status?: 'draft' | 'published' | 'archived';
      change_note?: string | null;
    };
    let updated = await this.deps.updateEntry.execute(id, {
      title: body.title,
      bodyMd: body.body_md,
      categoryId: body.category_id,
      tags: body.tags,
      editorId: user.user_id,
      changeNote: body.change_note,
      requestId: c.get('requestId'),
    });
    if (body.status && body.status !== updated.status) {
      updated = await this.deps.setStatus.execute(
        id,
        body.status,
        user.user_id,
        c.get('requestId'),
      );
    }
    return c.json({ success: true as const, data: toEntryWire(updated) });
  }

  async adminDeleteEntry(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireVerifier(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    await this.deps.setStatus.execute(
      id,
      'archived',
      user.user_id,
      c.get('requestId'),
    );
    await this.deps.repo.markDeleted(id, user.user_id);
    return c.json({ success: true as const, data: { deleted: true } });
  }

  async adminListRevisions(c: Context<{ Variables: AppVariables }>) {
    this.requireVerifier(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const items = await this.deps.listRevisions.execute(id);
    return c.json({
      success: true as const,
      data: { items: items.map(toRevisionWire) },
    });
  }

  async adminRestoreRevision(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireVerifier(c);
    const { id, revisionId } = c.req.valid('param' as never) as {
      id: string;
      revisionId: string;
    };
    const entry = await this.deps.restoreRevision.execute(
      id,
      revisionId,
      user.user_id,
      c.get('requestId') ?? null,
    );
    return c.json({ success: true as const, data: toEntryWire(entry) });
  }

  async adminListContributions(c: Context<{ Variables: AppVariables }>) {
    this.requireVerifier(c);
    const q = c.req.valid('query' as never) as {
      status?: 'pending' | 'needs_revision' | 'approved' | 'rejected';
      cursor?: string;
      limit: number;
    };
    const page = await this.deps.listContributions.execute(
      q.status,
      q.cursor,
      q.limit,
    );
    return c.json({
      success: true as const,
      data: {
        items: page.items.map(toContributionWire),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async adminReviewContribution(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireVerifier(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      decision: 'approve' | 'needs_revision' | 'reject';
      revision_note?: string | null;
      reject_reason_code?: string | null;
      reject_reason_text?: string | null;
    };
    const reviewed = await this.deps.reviewContribution.execute({
      contributionId: id,
      decision: body.decision,
      reviewerId: user.user_id,
      revisionNote: body.revision_note,
      rejectReasonCode: body.reject_reason_code,
      rejectReasonText: body.reject_reason_text,
      requestId: c.get('requestId'),
    });
    return c.json({ success: true as const, data: toContributionWire(reviewed) });
  }

  async adminTakedownComment(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireVerifier(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    await this.deps.takedownComment.execute(id, user.user_id);
    return c.json({ success: true as const, data: { taken_down: true } });
  }

  async adminListReports(c: Context<{ Variables: AppVariables }>) {
    this.requireVerifier(c);
    const q = c.req.valid('query' as never) as {
      status?: 'open' | 'resolved' | 'dismissed';
      cursor?: string;
      limit: number;
    };
    const page = await this.deps.reports.list(q.status, q.cursor, q.limit);
    return c.json({
      success: true as const,
      data: {
        items: page.items.map((item) => ({
          id: item.id,
          target_type: item.targetType,
          target_id: item.targetId,
          user_id: item.userId,
          username: item.username,
          reason_code: item.reasonCode,
          note: item.note,
          status: item.status,
          resolution: item.resolution,
          created_at: item.createdAt.toISOString(),
        })),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async adminResolveReport(c: Context<{ Variables: AppVariables }>) {
    const user = this.requireVerifier(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      resolution: 'dismissed' | 'taken_down';
      resolution_note?: string | null;
    };
    const resolved = await this.deps.reports.resolve({
      reportId: id,
      resolution: body.resolution,
      resolutionNote: body.resolution_note ?? null,
      actorId: user.user_id,
    });
    return c.json({
      success: true as const,
      data: {
        id: resolved.id,
        status: resolved.status,
        resolution: resolved.resolution,
      },
    });
  }
}
