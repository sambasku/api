import type { Context } from 'hono';
import type { UgcCommentLemmaRepository } from '@/modules/ugc-comment-lemma/domain/repositories/ugc-comment-lemma.repository';
import { attachLemmaLinksToNestedCommentWireItems } from '@/modules/ugc-comment-lemma/presentation/enrich-comment-lemma-links';
import { BadRequestError, UnauthorizedError } from '@/shared/errors/app-error';
import { redactEntityCommentAudio } from '@/shared/comment/entity-comment-wire';
import { MAX_AUDIO_BYTES } from '@/modules/word/application/utils/validate-audio-file';
import type { CreateArticleCommentAudioUseCase } from '../../application/use-cases/article-comment-audio.use-case';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { AppVariables, AuthUser } from '@/shared/types';
import type {
  Article,
  ArticleComment,
  ArticleContribution,
  ArticleRevision,
  EncyclopediaCategory,
  EncyclopediaTag,
} from '../../domain/entities/encyclopedia.entity';
import type {
  CreateArticleUseCase,
  GetArticleBySlugUseCase,
  ListArticleRevisionsUseCase,
  ListArticlesUseCase,
  ListEncyclopediaCategoriesUseCase,
  MergeTagUseCase,
  RestoreArticleRevisionUseCase,
  SearchArticlesUseCase,
  SetArticleStatusUseCase,
  UpdateArticleUseCase,
} from '../../application/use-cases/article.use-cases';
import type {
  CreateArticleCommentUseCase,
  DeleteArticleCommentUseCase,
  ListArticleCommentsUseCase,
  ListArticleContributionsUseCase,
  ListMyArticleContributionsUseCase,
  ReviewArticleContributionUseCase,
  SubmitArticleContributionUseCase,
  UpdateArticleContributionUseCase,
  TakedownArticleCommentUseCase,
  ToggleArticleBookmarkUseCase,
  SetArticleClapCountUseCase,
  UpdateArticleCommentUseCase,
} from '../../application/use-cases/encyclopedia-contribution.use-cases';
import type { ArticleReportUseCases } from '../../application/use-cases/article-report.use-cases';
import type { ArticleRepository } from '../../domain/repositories/encyclopedia.repository';
import type {
  ListArticlesQuery,
  SearchArticlesQuery,
  SubmitContributionBody,
} from './validators/encyclopedia.validator';

function requireUser(c: Context<{ Variables: AppVariables }>): AuthUser {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError();
  return user;
}

function publicName(username: string | null, displayName: string | null): string | null {
  return displayName ?? username;
}

function toRelatedWire(
  items: Array<{
    kind: string;
    id: string;
    slug: string | null;
    title: string;
    coverUrl: string | null;
  }>,
) {
  return items.map((r) => ({
    kind: r.kind,
    id: r.id,
    slug: r.slug,
    title: r.title,
    cover_url: r.coverUrl,
  }));
}

function toArticleWire(
  a: Article,
  opts?: {
    bookmarked?: boolean | null;
    clap_total?: number;
    my_clap_count?: number | null;
    related?: Array<{
      kind: string;
      id: string;
      slug: string | null;
      title: string;
      coverUrl: string | null;
    }>;
  },
) {
  const authorDeleted = a.authorDeletedAt !== null;
  return {
    id: a.id,
    slug: a.slug,
    title: a.title,
    excerpt: a.excerpt,
    body_md: a.bodyMd,
    cover_url: a.coverUrl,
    cover_ori: a.coverOri,
    category_id: a.categoryId,
    category: { id: a.categoryId, name: a.categoryName ?? a.categoryId },
    tags: a.tags,
    source_url: a.sourceUrl,
    references_md: a.referencesMd,
    author: {
      user_id: a.authorUserId,
      username: authorDeleted ? null : a.authorUsername,
      display_name: authorDeleted
        ? null
        : publicName(a.authorUsername, a.authorDisplayName),
      avatar_url: authorDeleted ? null : a.authorAvatarUrl,
      is_verifier: !authorDeleted && isVerifierRole(a.authorRole ?? ''),
      is_sponsor: !authorDeleted && a.sponsorTier != null,
      sponsor_tier: authorDeleted ? null : (a.sponsorTier ?? null),
      displayed_role_badge: authorDeleted ? null : (a.displayedRoleBadge ?? null),
    },
    status: a.status,
    published_at: a.publishedAt?.toISOString() ?? null,
    created_at: a.createdAt.toISOString(),
    updated_at: a.updatedAt?.toISOString() ?? null,
    /** null = tamu / tidak dicek; true/false = status bookmark user login. */
    bookmarked: opts?.bookmarked ?? null,
    clap_total: opts?.clap_total ?? 0,
    my_clap_count: opts?.my_clap_count ?? null,
    related: toRelatedWire(opts?.related ?? []),
  };
}

function toArticleListItem(a: Article) {
  return {
    id: a.id,
    slug: a.slug,
    title: a.title,
    excerpt: a.excerpt,
    cover_url: a.coverUrl,
    category_id: a.categoryId,
    category: { id: a.categoryId, name: a.categoryName ?? a.categoryId },
    tags: a.tags,
    published_at: a.publishedAt?.toISOString() ?? null,
    created_at: a.createdAt.toISOString(),
    updated_at: a.updatedAt?.toISOString() ?? null,
  };
}

function toCommentWire(c: ArticleComment) {
  const deleted = c.authorDeletedAt !== null;
  return {
    id: c.id,
    article_id: c.articleId,
    parent_id: c.parentId ?? null,
    user: {
      user_id: c.userId,
      username: deleted ? null : c.username,
      display_name: deleted ? null : publicName(c.username, c.displayName),
      avatar_url: deleted ? null : c.avatarUrl,
      is_verifier: !deleted && isVerifierRole(c.userRole ?? ''),
      is_sponsor: !deleted && c.sponsorTier != null,
      sponsor_tier: deleted ? null : (c.sponsorTier ?? null),
      displayed_role_badge: deleted ? null : (c.displayedRoleBadge ?? null),
    },
    body: c.body,
    image_url: c.imageUrl,
    sticker_id: c.stickerId ?? null,
    ...redactEntityCommentAudio({ status: c.status, audio: c.audio }),
    status: c.status,
    is_edited: c.isEdited,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt?.toISOString() ?? null,
  };
}

function toContributionWire(c: ArticleContribution) {
  return {
    id: c.id,
    kind: c.kind,
    status: c.status,
    article_id: c.articleId,
    article: c.articleId
      ? { id: c.articleId, slug: c.articleSlug, title: c.articleTitle }
      : null,
    payload: c.payload,
    base_updated_at: c.baseUpdatedAt?.toISOString() ?? null,
    revision_note: c.revisionNote,
    reject_reason_code: c.rejectReasonCode,
    reject_reason_text: c.rejectReasonText,
    result_article_id: c.resultArticleId,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt?.toISOString() ?? null,
    reviewed_at: c.reviewedAt?.toISOString() ?? null,
  };
}

function toRevisionWire(r: ArticleRevision) {
  return {
    id: r.id,
    article_id: r.articleId,
    editor_id: r.editorId,
    editor_username: r.editorUsername,
    contribution_id: r.contributionId,
    title: r.title,
    excerpt: r.excerpt,
    body_md: r.bodyMd,
    category_id: r.categoryId,
    tags: r.tags,
    change_note: r.changeNote,
    created_at: r.createdAt.toISOString(),
  };
}

function toCategoryWire(c: EncyclopediaCategory) {
  return { id: c.id, name: c.name, status: c.status, sort_order: c.sortOrder };
}

function toTagWire(t: EncyclopediaTag) {
  return { id: t.id, slug: t.slug, name: t.name };
}

export interface EncyclopediaControllerDeps {
  repo: ArticleRepository;
  listArticles: ListArticlesUseCase;
  getArticle: GetArticleBySlugUseCase;
  searchArticles: SearchArticlesUseCase;
  listCategories: ListEncyclopediaCategoriesUseCase;
  createArticle: CreateArticleUseCase;
  updateArticle: UpdateArticleUseCase;
  setStatus: SetArticleStatusUseCase;
  listRevisions: ListArticleRevisionsUseCase;
  restoreRevision: RestoreArticleRevisionUseCase;
  mergeTag: MergeTagUseCase;
  listComments: ListArticleCommentsUseCase;
  createComment: CreateArticleCommentUseCase;
  createCommentAudio: CreateArticleCommentAudioUseCase;
  updateComment: UpdateArticleCommentUseCase;
  deleteComment: DeleteArticleCommentUseCase;
  takedownComment: TakedownArticleCommentUseCase;
  ugcLemmaLinks?: UgcCommentLemmaRepository;
  toggleBookmark: ToggleArticleBookmarkUseCase;
  setClapCount: SetArticleClapCountUseCase;
  submitContribution: SubmitArticleContributionUseCase;
  /** Alias runtime: ResubmitArticleContributionUseCase (= UpdateArticleContributionUseCase). */
  resubmitContribution: UpdateArticleContributionUseCase;
  listMyContributions: ListMyArticleContributionsUseCase;
  listContributions: ListArticleContributionsUseCase;
  reviewContribution: ReviewArticleContributionUseCase;
  reports: ArticleReportUseCases;
  listRelated: {
    execute(
      kind: 'article',
      id: string,
    ): Promise<
      Array<{
        kind: string;
        id: string;
        slug: string | null;
        title: string;
        coverUrl: string | null;
      }>
    >;
  };
  replaceRelated: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    execute(input: any): Promise<unknown>;
  };
}

export class EncyclopediaController {
  constructor(private readonly deps: EncyclopediaControllerDeps) {}

  // -------------------------------------------------------------- publik

  async list(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as ListArticlesQuery;
    const page = await this.deps.listArticles.execute({
      categoryId: q.category_id,
      tags: q.tag,
      q: q.q,
      cursor: q.cursor,
      limit: q.limit,
    });
    return c.json({
      success: true as const,
      data: {
        items: page.items.map(toArticleListItem),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async search(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as SearchArticlesQuery;
    const items = await this.deps.searchArticles.execute(q.q, q.limit);
    return c.json({
      success: true as const,
      data: { items: items.map(toArticleListItem) },
    });
  }

  async detail(c: Context<{ Variables: AppVariables }>) {
    const { slug } = c.req.valid('param' as never) as { slug: string };
    const article = await this.deps.getArticle.execute(slug);
    const user = c.get('user');
    const [bookmarked, clapTotal, myClapCount, related] = await Promise.all([
      user
        ? this.deps.repo.isBookmarked(user.user_id, article.id)
        : Promise.resolve(null),
      this.deps.repo.sumClapTotal(article.id),
      user
        ? this.deps.repo.getUserClapCount(user.user_id, article.id)
        : Promise.resolve(null),
      this.deps.listRelated.execute('article', article.id),
    ]);
    return c.json({
      success: true as const,
      data: toArticleWire(article, {
        bookmarked,
        clap_total: clapTotal,
        my_clap_count: user ? myClapCount : null,
        related,
      }),
    });
  }

  async categories(c: Context<{ Variables: AppVariables }>) {
    const items = await this.deps.listCategories.execute();
    return c.json({
      success: true as const,
      data: {
        items: items
          .filter((cat) => cat.status === 'published')
          .map(toCategoryWire),
      },
    });
  }

  async tags(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as { q?: string; limit: number };
    const items = await this.deps.repo.listTags(q.q, q.limit);
    return c.json({
      success: true as const,
      data: { items: items.map(toTagWire) },
    });
  }

  // ------------------------------------------------------------ komentar

  async listComments(c: Context<{ Variables: AppVariables }>) {
    const { id } = c.req.valid('param' as never) as { id: string };
    const q = c.req.valid('query' as never) as { cursor?: string; limit: number };
    const page = await this.deps.listComments.execute(
      id,
      q.cursor,
      q.limit,
      c.get('user')?.user_id ?? null,
    );
    return c.json({
      success: true as const,
      data: {
        items: await (async () => {
          const repo = this.deps.ugcLemmaLinks;
          return attachLemmaLinksToNestedCommentWireItems(
            repo,
            'article_comment',
            page.items,
            (item) => toCommentWire(item),
          );
        })(),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async createComment(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      body?: string;
      image_url?: string | null;
      sticker_id?: string | null;
    };
    const comment = await this.deps.createComment.execute({
      articleId: id,
      parentId: (body as { parent_id?: string | null }).parent_id ?? null,
      userId: user.user_id,
      body: body.body ?? '',
      imageUrl: body.image_url ?? null,
      stickerId: body.sticker_id ?? null,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toCommentWire(comment) }, 201);
  }

  async createCommentAudio(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const contentLength = Number(c.req.header('content-length') ?? 0);
    if (contentLength > MAX_AUDIO_BYTES + 1024 * 1024) {
      throw new BadRequestError('AUDIO_TOO_LARGE', 'File audio terlalu besar (maks 5 MB)', [
        { field: 'audio', message: 'Ukuran maksimal 5 MB' },
      ]);
    }
    const body = await c.req.parseBody({ all: true });
    const audioPart = body['audio'];
    if (!audioPart || typeof audioPart === 'string') {
      throw new BadRequestError('VALIDATION_ERROR', 'File audio wajib diunggah', [
        { field: 'audio', message: 'Field multipart `audio` wajib berisi file' },
      ]);
    }
    const file = audioPart as File;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const comment = await this.deps.createCommentAudio.execute({
      articleId: id,
      parentId: typeof body['parent_id'] === 'string' ? body['parent_id'] : null,
      userId: user.user_id,
      bytes,
      mimeType: file.type || null,
      filename: file.name || null,
      body: typeof body['body'] === 'string' ? body['body'] : null,
      durationMs: body['duration_ms'],
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toCommentWire(comment) }, 201);
  }

  async getCommentEditHistory(c: Context<{ Variables: AppVariables }>) {
    const { id } = c.req.valid('param' as never) as { id: string };
    const data = await this.deps.listComments.getEditHistory(id);
    return c.json({ success: true as const, data });
  }

  async updateComment(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as { body: string };
    const updated = await this.deps.updateComment.execute({
      commentId: id,
      userId: user.user_id,
      body: body.body,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toCommentWire(updated) });
  }

  async deleteComment(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    await this.deps.deleteComment.execute(id, user.user_id);
    return c.json({ success: true as const, data: { deleted: true } });
  }

  async takedownComment(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    await this.deps.takedownComment.execute(id, user.user_id);
    return c.json({ success: true as const, data: { taken_down: true } });
  }

  async toggleBookmark(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const bookmarked = await this.deps.toggleBookmark.execute(user.user_id, id);
    return c.json({ success: true as const, data: { bookmarked } });
  }

  async setClaps(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as { count: number };
    const data = await this.deps.setClapCount.execute(user.user_id, id, body.count);
    return c.json({ success: true as const, data });
  }

  // ---------------------------------------------------------- kontribusi

  async submitContribution(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const body = c.req.valid('json' as never) as SubmitContributionBody;
    const created = await this.deps.submitContribution.execute({
      userId: user.user_id,
      kind: body.kind,
      articleId: body.article_id ?? null,
      payload: {
        title: body.title,
        excerpt: body.excerpt,
        body_md: body.body_md,
        category_id: body.category_id,
        tags: body.tags,
        cover_url: body.cover_url ?? null,
        cover_ori: body.cover_ori ?? null,
        source_url: body.source_url ?? null,
        references_md: body.references_md ?? null,
        related: body.related,
      },
      requestId: c.get('requestId') ?? null,
    });
    const finalContribution = isVerifierRole(user.roles)
      ? await this.deps.reviewContribution.execute({
          contributionId: created.id,
          decision: 'approve',
          reviewerId: user.user_id,
          requestId: c.get('requestId') ?? null,
        })
      : created;
    return c.json({ success: true as const, data: toContributionWire(finalContribution) }, 201);
  }

  async resubmitContribution(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as SubmitContributionBody;
    const updated = await this.deps.resubmitContribution.execute({
      contributionId: id,
      userId: user.user_id,
      payload: {
        title: body.title,
        excerpt: body.excerpt,
        body_md: body.body_md,
        category_id: body.category_id,
        tags: body.tags,
        cover_url: body.cover_url ?? null,
        cover_ori: body.cover_ori ?? null,
        source_url: body.source_url ?? null,
        references_md: body.references_md ?? null,
        related: body.related,
      },
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toContributionWire(updated) }, 200);
  }

  async myContributions(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const q = c.req.valid('query' as never) as { cursor?: string; limit: number };
    const page = await this.deps.listMyContributions.execute(
      user.user_id,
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

  // ------------------------------------------------------------- laporan

  async submitReport(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const body = c.req.valid('json' as never) as {
      target_type: 'article' | 'article_comment';
      target_id: string;
      reason_code: string;
      note?: string | null;
    };
    const report = await this.deps.reports.submit({
      userId: user.user_id,
      targetType: body.target_type,
      targetId: body.target_id,
      reasonCode: body.reason_code as never,
      note: body.note ?? null,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: report }, 201);
  }

  // --------------------------------------------------------------- admin

  async adminListArticles(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as {
      status?: 'draft' | 'published' | 'archived';
      category_id?: string;
      q?: string;
      cursor?: string;
      limit: number;
    };
    const page = await this.deps.repo.list({
      categoryId: q.category_id,
      q: q.q,
      cursor: q.cursor,
      limit: q.limit,
    });
    // Admin melihat semua status: filter status di sisi aplikasi (halaman kecil).
    const items = q.status
      ? page.items.filter((item) => item.status === q.status)
      : page.items;
    return c.json({
      success: true as const,
      data: {
        items: items.map((a) => toArticleWire(a)),
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async adminCreateArticle(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const body = c.req.valid('json' as never) as {
      slug?: string;
      title: string;
      excerpt: string;
      body_md: string;
      category_id: string;
      tags: string[];
      cover_url?: string | null;
      cover_ori?: string | null;
      source_url?: string | null;
      references_md?: string | null;
      related?: Array<{ kind: string; id?: string; slug?: string }>;
      status: 'draft' | 'published';
    };
    const created = await this.deps.createArticle.execute({
      slug: body.slug,
      title: body.title,
      excerpt: body.excerpt,
      bodyMd: body.body_md,
      categoryId: body.category_id,
      tags: body.tags,
      coverUrl: body.cover_url ?? null,
      coverOri: body.cover_ori ?? null,
      sourceUrl: body.source_url ?? null,
      referencesMd: body.references_md ?? null,
      authorUserId: user.user_id,
      status: body.status,
      requestId: c.get('requestId') ?? null,
    });
    if (body.related) {
      await this.deps.replaceRelated.execute({
        anchor: { kind: 'article', id: created.id },
        related: body.related,
        createdBy: user.user_id,
      });
    }
    const related = await this.deps.listRelated.execute('article', created.id);
    return c.json(
      { success: true as const, data: toArticleWire(created, { related }) },
      201,
    );
  }

  async adminUpdateArticle(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      title: string;
      excerpt: string;
      body_md: string;
      category_id: string;
      tags: string[];
      cover_url?: string | null;
      cover_ori?: string | null;
      source_url?: string | null;
      references_md?: string | null;
      related?: Array<{ kind: string; id?: string; slug?: string }>;
      status?: 'draft' | 'published' | 'archived';
      change_note?: string | null;
    };
    const updated = await this.deps.updateArticle.execute(id, {
      title: body.title,
      excerpt: body.excerpt,
      bodyMd: body.body_md,
      categoryId: body.category_id,
      tags: body.tags,
      coverUrl: body.cover_url ?? null,
      coverOri: body.cover_ori ?? null,
      sourceUrl: body.source_url ?? null,
      referencesMd: body.references_md ?? null,
      editorId: user.user_id,
      changeNote: body.change_note ?? null,
      requestId: c.get('requestId') ?? null,
    });
    if (body.related) {
      await this.deps.replaceRelated.execute({
        anchor: { kind: 'article', id },
        related: body.related,
        createdBy: user.user_id,
      });
    }
    const final =
      body.status && body.status !== updated.status
        ? await this.deps.setStatus.execute(
            id,
            body.status,
            user.user_id,
            c.get('requestId') ?? null,
          )
        : updated;
    const related = await this.deps.listRelated.execute('article', final.id);
    return c.json({
      success: true as const,
      data: toArticleWire(final, { related }),
    });
  }

  async adminDeleteArticle(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const article = await this.deps.repo.findById(id);
    if (!article) {
      return c.json(
        {
          success: false as const,
          error_code: 'ARTICLE_NOT_FOUND',
          message: 'Artikel tidak ditemukan',
          details: null,
        },
        404,
      );
    }
    await this.deps.setStatus.execute(id, 'archived', user.user_id);
    await this.deps.repo.markDeleted(id);
    return c.json({ success: true as const, data: { deleted: true } });
  }

  async adminListRevisions(c: Context<{ Variables: AppVariables }>) {
    const { id } = c.req.valid('param' as never) as { id: string };
    const items = await this.deps.listRevisions.execute(id);
    return c.json({
      success: true as const,
      data: { items: items.map(toRevisionWire) },
    });
  }

  async adminRestoreRevision(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id, revisionId } = c.req.valid('param' as never) as {
      id: string;
      revisionId: string;
    };
    const article = await this.deps.restoreRevision.execute(
      id,
      revisionId,
      user.user_id,
      c.get('requestId') ?? null,
    );
    return c.json({ success: true as const, data: toArticleWire(article) });
  }

  async adminCreateCategory(c: Context<{ Variables: AppVariables }>) {
    const body = c.req.valid('json' as never) as {
      id: string;
      name: string;
      sort_order: number;
    };
    const created = await this.deps.repo.createCategory({
      id: body.id,
      name: body.name,
      sortOrder: body.sort_order,
    });
    return c.json({ success: true as const, data: toCategoryWire(created) }, 201);
  }

  async adminUpdateCategory(c: Context<{ Variables: AppVariables }>) {
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      name?: string;
      status?: string;
      sort_order?: number;
    };
    const updated = await this.deps.repo.updateCategory(id, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.status !== undefined
        ? { status: body.status as 'draft' | 'published' | 'archived' }
        : {}),
      ...(body.sort_order !== undefined ? { sortOrder: body.sort_order } : {}),
    });
    if (!updated) {
      return c.json(
        {
          success: false as const,
          error_code: 'CATEGORY_NOT_FOUND',
          message: 'Kategori tidak ditemukan',
          details: null,
        },
        404,
      );
    }
    return c.json({ success: true as const, data: toCategoryWire(updated) });
  }

  async adminRenameTag(c: Context<{ Variables: AppVariables }>) {
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as { name: string };
    const updated = await this.deps.repo.renameTag(id, body.name);
    if (!updated) {
      return c.json(
        {
          success: false as const,
          error_code: 'TAG_NOT_FOUND',
          message: 'Tag tidak ditemukan',
          details: null,
        },
        404,
      );
    }
    return c.json({ success: true as const, data: toTagWire(updated) });
  }

  async adminMergeTag(c: Context<{ Variables: AppVariables }>) {
    const body = c.req.valid('json' as never) as {
      from_tag_id: string;
      into_tag_id: string;
    };
    await this.deps.mergeTag.execute(body.from_tag_id, body.into_tag_id);
    return c.json({ success: true as const, data: { merged: true } });
  }

  async adminListContributions(c: Context<{ Variables: AppVariables }>) {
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
    const user = requireUser(c);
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
      revisionNote: body.revision_note ?? null,
      rejectReasonCode: body.reject_reason_code ?? null,
      rejectReasonText: body.reject_reason_text ?? null,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toContributionWire(reviewed) });
  }

  async adminListReports(c: Context<{ Variables: AppVariables }>) {
    const q = c.req.valid('query' as never) as {
      status?: 'open' | 'resolved' | 'dismissed';
      cursor?: string;
      limit: number;
    };
    const page = await this.deps.reports.list(q.status, q.cursor, q.limit);
    return c.json({ success: true as const, data: page });
  }

  async adminResolveReport(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const { id } = c.req.valid('param' as never) as { id: string };
    const body = c.req.valid('json' as never) as {
      resolution: 'dismissed' | 'taken_down';
      note?: string | null;
    };
    const report = await this.deps.reports.resolve({
      reportId: id,
      actorId: user.user_id,
      resolution: body.resolution,
      resolutionNote: body.note ?? null,
    });
    return c.json({ success: true as const, data: report });
  }
}
