import { redactEntityCommentAudio } from '@/shared/comment/entity-comment-wire';
import type { CreateJinyeCommentAudioUseCase } from '../../application/use-cases/create-jinye-comment-audio.use-case';
import type { Context } from 'hono';
import {
  BadRequestError,
  UnauthorizedError,
} from '@/shared/errors/app-error';
import { isVerifierRole } from '@/modules/word/application/utils/resolve-publication';
import type { ImageController } from '@/modules/image/presentation/v1/image.controller';
import { MAX_IMAGE_BYTES } from '@/modules/public-image/application/utils/validate-image-file';
import type { UploadPublicImageUseCase } from '@/modules/public-image/application/use-cases/upload-public-image.use-case';
import { MAX_AUDIO_BYTES } from '@/modules/word/application/utils/validate-audio-file';
import type { AppVariables, AuthUser } from '@/shared/types';
import type { Jinye, JinyeComment } from '../../domain/entities/jinye.entity';
import type { CreateJinyeUseCase } from '../../application/use-cases/create-jinye.use-case';
import type { ListPublishedJinyeUseCase } from '../../application/use-cases/list-published-jinye.use-case';
import type { ListJinyeCirclesUseCase } from '../../application/use-cases/list-jinye-circles.use-case';
import type { RecordJinyeViewUseCase } from '../../application/use-cases/record-jinye-view.use-case';
import type { ListJinyeViewersUseCase } from '../../application/use-cases/list-jinye-viewers.use-case';
import type { CountJinyeViewersUseCase } from '../../application/use-cases/count-jinye-viewers.use-case';
import type { GetJinyeDetailUseCase } from '../../application/use-cases/get-jinye-detail.use-case';
import type { DeleteJinyeUseCase } from '../../application/use-cases/delete-jinye.use-case';
import type { AttachJinyeAudioUseCase } from '../../application/use-cases/attach-jinye-audio.use-case';
import type { CreateJinyeCommentUseCase } from '../../application/use-cases/create-jinye-comment.use-case';
import type { ListJinyeCommentsUseCase } from '../../application/use-cases/list-jinye-comments.use-case';
import type { DeleteJinyeCommentUseCase } from '../../application/use-cases/delete-jinye-comment.use-case';
import type { UpdateJinyeCommentUseCase } from '../../application/use-cases/update-jinye-comment.use-case';
import type { GetJinyeCommentEditHistoryUseCase } from '../../application/use-cases/get-jinye-comment-edit-history.use-case';
import type { ArchiveJinyeUseCase } from '../../application/use-cases/archive-jinye.use-case';
import type { UnarchiveJinyeUseCase } from '../../application/use-cases/unarchive-jinye.use-case';
import type { PinJinyeUseCase } from '../../application/use-cases/pin-jinye.use-case';
import type { UnpinJinyeUseCase } from '../../application/use-cases/unpin-jinye.use-case';
import type { ListArchivedJinyeUseCase } from '../../application/use-cases/list-archived-jinye.use-case';
import type { CreateJinyeLemmaLinkUseCase } from '../../application/use-cases/create-jinye-lemma-link.use-case';
import type { ProposeJinyeLemmaCorrectionUseCase } from '../../application/use-cases/propose-jinye-lemma-correction.use-case';
import type { ResolveJinyeLemmaCorrectionUseCase } from '../../application/use-cases/resolve-jinye-lemma-correction.use-case';
import type { DeleteJinyeLemmaLinkUseCase } from '../../application/use-cases/delete-jinye-lemma-link.use-case';
import type { ListJinyeLemmaLinksUseCase } from '../../application/use-cases/list-jinye-lemma-links.use-case';
import type { PromoteJinyeImageUseCase } from '../../application/use-cases/promote-jinye-image.use-case';
import type { PromoteJinyeExampleUseCase } from '../../application/use-cases/promote-jinye-example.use-case';
import type { PromoteJinyeAskAnswerUseCase } from '../../application/use-cases/promote-jinye-ask-answer.use-case';
import type { UpdateJinyeUseCase } from '../../application/use-cases/update-jinye.use-case';
import type { GetJinyeEditHistoryUseCase } from '../../application/use-cases/get-jinye-edit-history.use-case';
import type { RepostJinyeUseCase } from '../../application/use-cases/repost-jinye.use-case';
import type { UnrepostJinyeUseCase } from '../../application/use-cases/unrepost-jinye.use-case';
import type { QuoteJinyeUseCase } from '../../application/use-cases/quote-jinye.use-case';
import type { GetJinyeCreateQuotaUseCase } from '../../application/use-cases/get-jinye-create-quota.use-case';
import type {
  DeleteJinyeReactionUseCase,
  GetJinyeReactionSummaryUseCase,
  ListJinyeReactorsUseCase,
  PutJinyeReactionUseCase,
} from '../../application/use-cases/jinye-reaction.use-cases';
import type { JinyeReactionSummary } from '../../domain/repositories/jinye-reaction.repository';
import type { ListAdminJinyeUseCase } from '../../application/use-cases/list-admin-jinye.use-case';
import type { TakedownJinyeUseCase } from '../../application/use-cases/takedown-jinye.use-case';
import type { TakedownJinyeCommentUseCase } from '../../application/use-cases/takedown-jinye-comment.use-case';
import type { JinyeLemmaLink } from '../../domain/entities/jinye.entity';
import type {
  CreateJinyeBody,
  CreateJinyeCommentBody,
  CreateJinyeLemmaLinkBody,
  ListAdminJinyeQuery,
  ListJinyeCirclesQuery,
  ListJinyeViewersQuery,
  ListJinyeReactorsQuery,
  ListJinyeQuery,
  PutJinyeReactionBody,
  PromoteJinyeExampleBody,
  PromoteJinyeAskAnswerBody,
  PromoteJinyeImageBody,
  ProposeJinyeLemmaCorrectionBody,
  QuoteJinyeBody,
  ResolveJinyeLemmaCorrectionBody,
  UpdateJinyeBody,
  UpdateJinyeCommentBody,
} from './validators/jinye.validator';

function requireUser(c: Context<{ Variables: AppVariables }>): AuthUser {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError();
  return user;
}

function toCircleSlideWire(slide: { jinyeId: string; createdAt: Date; seen: boolean }) {
  return {
    jinye_id: slide.jinyeId,
    created_at: slide.createdAt.toISOString(),
    seen: slide.seen,
  };
}

function toWire(
  j: Jinye,
  opts?: { exposeStaging?: boolean; isPinned?: boolean },
) {
  const published = j.status === 'published';
  const images = j.images.map((img) => {
    const hasPublic = typeof img.publicUrl === 'string' && img.publicUrl.length > 0;
    return {
      status: (hasPublic ? 'published' : 'pending_review') as
        | 'published'
        | 'pending_review',
      public_url: hasPublic ? img.publicUrl : null,
      content_warnings: hasPublic ? img.contentWarnings : [],
      ...(opts?.exposeStaging && !hasPublic
        ? { url: img.url, provider_file_id: img.providerFileId }
        : {}),
    };
  });

  const visible = published || !!opts?.exposeStaging;
  const audio =
    visible && j.audio
      ? {
          audio_url: j.audio.url,
          audio_mime_type: j.audio.mimeType,
          audio_duration_ms: j.audio.durationMs,
        }
      : null;

  return {
    id: j.id,
    user_id: j.userId,
    username: j.username,
    display_name: j.displayName,
    avatar_url: j.avatarUrl,
    is_verifier: isVerifierRole(j.userRole ?? ''),
    is_sponsor: j.sponsorTier != null,
    sponsor_tier: j.sponsorTier ?? null,
    displayed_role_badge: j.displayedRoleBadge ?? null,
    body: visible ? j.body : null,
    canvas_color: visible ? j.canvasColor : null,
    text_color: visible ? j.textColor : null,
    images,
    audio,
    repost_of_id: j.repostOfId,
    quote_body: visible ? j.quoteBody : null,
    status: j.status,
    comment_count: j.publishedCommentCount,
    repost_count: j.repostCount,
    upvotes: 0,
    downvotes: 0,
    created_at: j.createdAt.toISOString(),
    updated_at: j.updatedAt?.toISOString() ?? null,
    is_edited: !!j.isEdited,
    is_pinned: opts?.isPinned === true,
    ask_lemma: j.askLemma ?? null,
    ask_word_id: j.askWordId ?? null,
  };
}

type JinyeCommentImageWire = {
  status: 'published' | 'pending_review';
  public_url: string | null;
  content_warnings: string[];
  url?: string | null;
  provider_file_id?: string | null;
};

type JinyeCommentWire = {
  id: string;
  jinye_id: string;
  parent_id: string | null;
  user_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  is_verifier: boolean;
  is_sponsor: boolean;
  sponsor_tier: string | null;
  displayed_role_badge: string | null;
  body: string;
  sticker_id: string | null;
  audio_url: string | null;
  audio_mime_type: string | null;
  audio_duration_ms: number | null;
  images: JinyeCommentImageWire[];
  status: string;
  created_at: string;
  updated_at: string | null;
  is_edited: boolean;
  upvotes: number;
  downvotes: number;
  replies?: JinyeCommentWire[];
};

function toCommentWire(
  c: JinyeComment,
  opts?: { exposeStaging?: boolean; includeReplies?: boolean },
): JinyeCommentWire {
  const images: JinyeCommentImageWire[] = c.images.map((img) => {
    const hasPublic = typeof img.publicUrl === 'string' && img.publicUrl.length > 0;
    return {
      status: (hasPublic ? 'published' : 'pending_review') as
        | 'published'
        | 'pending_review',
      public_url: hasPublic ? img.publicUrl : null,
      content_warnings: hasPublic ? img.contentWarnings : [],
      ...(opts?.exposeStaging && !hasPublic
        ? { url: img.url, provider_file_id: img.providerFileId }
        : {}),
    };
  });

  const wire: JinyeCommentWire = {
    id: c.id,
    jinye_id: c.jinyeId,
    parent_id: c.parentId,
    user_id: c.userId,
    username: c.username,
    display_name: c.displayName,
    avatar_url: c.avatarUrl,
    is_verifier: isVerifierRole(c.userRole ?? ''),
    is_sponsor: c.sponsorTier != null,
    sponsor_tier: c.sponsorTier ?? null,
    displayed_role_badge: c.displayedRoleBadge ?? null,
    body: c.body,
    sticker_id: c.stickerId ?? null,
    ...redactEntityCommentAudio({ status: c.status as 'published' | 'taken_down' | 'deleted_by_author', audio: c.audio ?? null }),
    images,
    status: c.status,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt?.toISOString() ?? null,
    is_edited: !!c.isEdited,
    upvotes: 0,
    downvotes: 0,
  };
  if (opts?.includeReplies) {
    wire.replies = (c.replies ?? []).map((r) =>
      toCommentWire(r, { exposeStaging: opts.exposeStaging }),
    );
  }
  return wire;
}

function toReactionSummaryWire(summary: JinyeReactionSummary) {
  return {
    counts_by_kind: summary.countsByKind,
    total: summary.total,
    my_kind: summary.myKind,
  };
}

export class JinyeController {
  constructor(
    private readonly deps: {
      create: CreateJinyeUseCase;
      getCreateQuota: GetJinyeCreateQuotaUseCase;
      listPublished: ListPublishedJinyeUseCase;
      listCircles: ListJinyeCirclesUseCase;
      recordView: RecordJinyeViewUseCase;
      listViewers: ListJinyeViewersUseCase;
      countViewers: CountJinyeViewersUseCase;
      getDetail: GetJinyeDetailUseCase;
      previewAsk?: (lemma: string) => Promise<{
        found: boolean;
        lemma: string;
        status: string | null;
        meanings: string[];
      }>;
      listAskAnswers?: (jinyeId: string) => Promise<
        {
          commentId: string;
          userId: string;
          username: string | null;
          displayName: string | null;
          body: string;
          wordId: string;
          meaningId: string;
          isVerified: boolean;
          status: string;
        }[]
      >;
      deleteJinye: DeleteJinyeUseCase;
      attachAudio: AttachJinyeAudioUseCase;
      uploadImage: UploadPublicImageUseCase;
      createComment: CreateJinyeCommentUseCase;
      createCommentAudio?: CreateJinyeCommentAudioUseCase;
      listComments: ListJinyeCommentsUseCase;
      deleteComment: DeleteJinyeCommentUseCase;
      updateComment: UpdateJinyeCommentUseCase;
      commentEditHistory: GetJinyeCommentEditHistoryUseCase;
      archive: ArchiveJinyeUseCase;
      unarchive: UnarchiveJinyeUseCase;
      pin: PinJinyeUseCase;
      unpin: UnpinJinyeUseCase;
      listArchived: ListArchivedJinyeUseCase;
      createLemmaLink: CreateJinyeLemmaLinkUseCase;
      listLemmaLinks: ListJinyeLemmaLinksUseCase;
      proposeLemmaCorrection: ProposeJinyeLemmaCorrectionUseCase;
      resolveLemmaCorrection: ResolveJinyeLemmaCorrectionUseCase;
      deleteLemmaLink: DeleteJinyeLemmaLinkUseCase;
      promoteExample: PromoteJinyeExampleUseCase;
      promoteAskAnswer: PromoteJinyeAskAnswerUseCase;
      promoteImage: PromoteJinyeImageUseCase;
      update: UpdateJinyeUseCase;
      editHistory: GetJinyeEditHistoryUseCase;
      repost: RepostJinyeUseCase;
      unrepost: UnrepostJinyeUseCase;
      quote: QuoteJinyeUseCase;
      listAdmin: ListAdminJinyeUseCase;
      takedown: TakedownJinyeUseCase;
      takedownComment: TakedownJinyeCommentUseCase;
      imageController: ImageController;
      getReactionSummary: GetJinyeReactionSummaryUseCase;
      putReaction: PutJinyeReactionUseCase;
      deleteReaction: DeleteJinyeReactionUseCase;
      listReactors: ListJinyeReactorsUseCase;
    },
  ) {}

  async listAdmin(
    c: Context<{ Variables: AppVariables }>,
    query: ListAdminJinyeQuery,
  ) {
    const page = await this.deps.listAdmin.execute({
      limit: query.limit,
      cursor: query.cursor,
      status: query.status,
      username: query.username,
    });
    return c.json({
      success: true as const,
      data: page.items.map((j) => toWire(j, { exposeStaging: true })),
      meta: {
        limit: query.limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async takedown(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    const row = await this.deps.takedown.execute({
      id,
      actorId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({
      success: true as const,
      data: toWire(row, { exposeStaging: true }),
    });
  }

  async takedownComment(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    await this.deps.takedownComment.execute({
      commentId: id,
      actorId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: null });
  }

  uploadCredentials(c: Context<{ Variables: AppVariables }>, folder: string) {
    return this.deps.imageController.uploadCredentials(c, folder);
  }

  async createQuotaStatus(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    const status = await this.deps.getCreateQuota.execute(user.user_id);
    return c.json(
      {
        success: true as const,
        data: {
          available_at: status.availableAt,
          cooldown_seconds: status.cooldownSeconds,
          last_created_at: status.lastCreatedAt,
        },
      },
      200,
    );
  }

  async create(c: Context<{ Variables: AppVariables }>, body: CreateJinyeBody) {
    const user = requireUser(c);
    const row = await this.deps.create.execute({
      userId: user.user_id,
      body: body.body,
      images: (body.images ?? []).map((i) => ({
        url: i.url,
        providerFileId: i.provider_file_id,
        publicUrl: i.url,
        contentWarnings: [],
      })),
      hasPendingAudio: body.has_pending_audio === true,
      canvasColor: body.canvas_color ?? null,
      textColor: body.text_color ?? null,
      askLemma: body.ask_lemma ?? null,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toWire(row, { exposeStaging: true }) }, 201);
  }

  async list(c: Context<{ Variables: AppVariables }>, q: ListJinyeQuery) {
    const page = await this.deps.listPublished.execute({
      limit: q.limit,
      cursor: q.cursor,
      userId: q.user_id,
      username: q.username,
      wordId: q.word_id,
      viewerId: c.get('user')?.user_id ?? null,
    });
    return c.json({
      data: page.items.map((j) =>
        toWire(j, { isPinned: page.pinnedId === j.id }),
      ),
      meta: { next_cursor: page.nextCursor },
    });
  }

  async listCircles(
    c: Context<{ Variables: AppVariables }>,
    q: ListJinyeCirclesQuery,
  ) {
    const user = c.get('user');
    const page = await this.deps.listCircles.execute({
      viewerId: user?.user_id ?? null,
      limit: q.limit,
    });
    return c.json({
      data: {
        me: page.me
          ? {
              user_id: page.me.userId,
              username: page.me.username,
              display_name: page.me.displayName,
              avatar_url: page.me.avatarUrl,
              jinye_id: page.me.jinyeId,
              created_at: page.me.createdAt?.toISOString() ?? null,
              thumb_url: page.me.thumbUrl,
              seen: page.me.seen,
              slides: page.me.slides.map(toCircleSlideWire),
            }
          : null,
        items: page.items.map((item) => ({
          user_id: item.userId,
          username: item.username,
          display_name: item.displayName,
          avatar_url: item.avatarUrl,
          jinye_id: item.jinyeId,
          created_at: item.createdAt.toISOString(),
          thumb_url: item.thumbUrl,
          seen: item.seen,
          slides: item.slides.map(toCircleSlideWire),
        })),
      },
    });
  }

  async recordView(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    await this.deps.recordView.execute({
      jinyeId: id,
      viewerId: user.user_id,
    });
    return c.body(null, 204);
  }

  async listViewers(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    q: ListJinyeViewersQuery,
  ) {
    const user = requireUser(c);
    const page = await this.deps.listViewers.execute({
      jinyeId: id,
      actorId: user.user_id,
      limit: q.limit,
      cursor: q.cursor,
    });
    return c.json({
      data: page.items.map((item) => ({
        user_id: item.userId,
        username: item.username,
        display_name: item.displayName,
        avatar_url: item.avatarUrl,
        seen_at: item.seenAt.toISOString(),
      })),
      meta: {
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async listArchived(c: Context<{ Variables: AppVariables }>, q: ListJinyeQuery) {
    const user = requireUser(c);
    const page = await this.deps.listArchived.execute({
      userId: user.user_id,
      limit: q.limit,
      cursor: q.cursor,
    });
    return c.json({
      data: page.items.map((j) => toWire(j, { exposeStaging: true })),
      meta: { next_cursor: page.nextCursor },
    });
  }

  async archive(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    const row = await this.deps.archive.execute({
      id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toWire(row, { exposeStaging: true }) });
  }

  async unarchive(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    const row = await this.deps.unarchive.execute({
      id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toWire(row, { exposeStaging: true }) });
  }

  async pin(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    const row = await this.deps.pin.execute({
      id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toWire(row, { exposeStaging: true, isPinned: true }) });
  }

  async unpin(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    await this.deps.unpin.execute({
      id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: { ok: true as const } });
  }

  async detail(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = c.get('user');
    const roles = user?.roles ?? [];
    const viewerIsAdmin = roles.some((r) =>
      ['admin', 'root', 'reviewer', 'editor'].includes(r),
    );
    const row = await this.deps.getDetail.execute({
      id,
      viewerId: user?.user_id ?? null,
      viewerIsAdmin,
    });
    const exposeStaging =
      !!user && (user.user_id === row.userId || viewerIsAdmin);
    const links = await this.deps.listLemmaLinks.execute(row.id);
    const answers = this.deps.listAskAnswers
      ? await this.deps.listAskAnswers(row.id)
      : [];
    const reactionSummary = await this.deps.getReactionSummary.execute({
      jinyeId: row.id,
      viewerUserId: user?.user_id ?? null,
      viewerIsAdmin,
    });
    const canSeeViewerCount =
      !!user && (user.user_id === row.userId || viewerIsAdmin);
    const viewerCount = canSeeViewerCount
      ? await this.deps.countViewers.execute(row.id)
      : undefined;
    return c.json({
      data: {
        ...toWire(row, {
          exposeStaging,
          isPinned: row.isPinned,
        }),
        lemma_links: links.map(toLemmaLinkWire),
        answers: answers.map((a) => ({
          comment_id: a.commentId,
          user_id: a.userId,
          username: a.username,
          display_name: a.displayName,
          body: a.body,
          word_id: a.wordId,
          meaning_id: a.meaningId,
          is_verified: a.isVerified,
          status: a.status,
        })),
        reaction_summary: toReactionSummaryWire(reactionSummary),
        ...(viewerCount !== undefined ? { viewer_count: viewerCount } : {}),
        ...(row.myAnswer
          ? {
              my_answer: {
                count: row.myAnswer.count,
                verified_count: row.myAnswer.verifiedCount,
                pending_count: row.myAnswer.pendingCount,
                rejected_count: row.myAnswer.rejectedCount,
              },
            }
          : {}),
      },
    });
  }

  async getReactions(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = c.get('user');
    const roles = user?.roles ?? [];
    const viewerIsAdmin = roles.some((r) =>
      ['admin', 'root', 'reviewer', 'editor'].includes(r),
    );
    const summary = await this.deps.getReactionSummary.execute({
      jinyeId: id,
      viewerUserId: user?.user_id ?? null,
      viewerIsAdmin,
    });
    return c.json({
      success: true as const,
      data: toReactionSummaryWire(summary),
    });
  }

  async putReaction(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: PutJinyeReactionBody,
  ) {
    const user = requireUser(c);
    const summary = await this.deps.putReaction.execute({
      jinyeId: id,
      userId: user.user_id,
      kind: body.kind,
    });
    return c.json({
      success: true as const,
      data: toReactionSummaryWire(summary),
    });
  }

  async deleteReaction(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    const summary = await this.deps.deleteReaction.execute({
      jinyeId: id,
      userId: user.user_id,
    });
    return c.json({
      success: true as const,
      data: toReactionSummaryWire(summary),
    });
  }

  async listReactors(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    q: ListJinyeReactorsQuery,
  ) {
    const user = requireUser(c);
    const roles = user.roles ?? [];
    const viewerIsAdmin = roles.some((r) =>
      ['admin', 'root', 'reviewer', 'editor'].includes(r),
    );
    const page = await this.deps.listReactors.execute({
      jinyeId: id,
      viewerUserId: user.user_id,
      kind: q.kind,
      limit: q.limit,
      cursor: q.cursor,
      viewerIsAdmin,
    });
    return c.json({
      data: page.items.map((item) => ({
        user_id: item.userId,
        username: item.username,
        display_name: item.displayName,
        avatar_url: item.avatarUrl,
        kind: item.kind,
        reacted_at: item.reactedAt.toISOString(),
      })),
      meta: {
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async remove(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    await this.deps.deleteJinye.execute({
      id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: { ok: true as const } });
  }

  /** Foto Jinye langsung ke repo GitHub (tanpa staging ImageKit). */
  async uploadImage(c: Context<{ Variables: AppVariables }>) {
    requireUser(c);
    const contentLength = Number(c.req.header('content-length') ?? 0);
    if (contentLength > MAX_IMAGE_BYTES + 1024 * 1024) {
      throw new BadRequestError('IMAGE_TOO_LARGE', 'File gambar terlalu besar (maks 5 MB)', [
        { field: 'file', message: 'Ukuran maksimal 5 MB' },
      ]);
    }
    const body = await c.req.parseBody({ all: true });
    const part = body['file'];
    if (!part || typeof part === 'string') {
      throw new BadRequestError('VALIDATION_ERROR', 'File gambar wajib diunggah', [
        { field: 'file', message: 'Field multipart `file` wajib berisi file' },
      ]);
    }
    const file = part as File;
    const out = await this.deps.uploadImage.execute({
      bytes: new Uint8Array(await file.arrayBuffer()),
      mimeType: file.type || null,
      filename: file.name || null,
      purpose: 'jinye',
    });
    return c.json(
      {
        data: {
          url: out.url,
          provider: out.provider,
          provider_file_id: out.providerFileId,
          sha: out.sha,
        },
      },
      201,
    );
  }

  async attachAudio(c: Context<{ Variables: AppVariables }>, jinyeId: string) {
    const user = requireUser(c);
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

    const row = await this.deps.attachAudio.execute({
      jinyeId,
      userId: user.user_id,
      bytes,
      mimeType: file.type || null,
      filename: file.name || null,
      durationMs: body['duration_ms'],
      requestId: c.get('requestId') ?? null,
    });

    return c.json({ data: toWire(row, { exposeStaging: true }) }, 200);
  }

  async createComment(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    body: CreateJinyeCommentBody,
  ) {
    const user = requireUser(c);
    const row = await this.deps.createComment.execute({
      jinyeId,
      userId: user.user_id,
      body: body.body,
      parentId: body.parent_id,
      stickerId: body.sticker_id ?? null,
      images: (body.images ?? []).map((i) => ({
        url: i.url,
        providerFileId: i.provider_file_id,
        publicUrl: i.url,
        contentWarnings: [],
      })),
      asAnswer: body.as_answer === true,
      roles: user.roles ?? [],
      requestId: c.get('requestId') ?? null,
    });
    const wire = toCommentWire(row, { exposeStaging: true });
    return c.json(
      {
        data:
          row.answerVerified == null
            ? wire
            : { ...wire, answer_verified: row.answerVerified },
      },
      201,
    );
  }

  async previewAsk(c: Context<{ Variables: AppVariables }>, lemma: string) {
    const data = this.deps.previewAsk
      ? await this.deps.previewAsk(lemma)
      : { found: false, lemma, status: null, meanings: [] as string[] };
    return c.json({ success: true as const, data }, 200);
  }

  async createCommentAudio(c: Context<{ Variables: AppVariables }>) {
    const user = requireUser(c);
    if (!this.deps.createCommentAudio) {
      throw new BadRequestError('FEATURE_UNAVAILABLE', 'Komentar suara belum aktif');
    }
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
    const created = await this.deps.createCommentAudio.execute({
      jinyeId: id,
      parentId: typeof body['parent_id'] === 'string' ? body['parent_id'] : null,
      userId: user.user_id,
      bytes,
      mimeType: file.type || null,
      filename: file.name || null,
      body: typeof body['body'] === 'string' ? body['body'] : null,
      durationMs: body['duration_ms'],
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ success: true as const, data: toCommentWire(created) }, 201);
  }

  async listComments(c: Context<{ Variables: AppVariables }>, jinyeId: string) {
    const user = c.get('user');
    const roles = user?.roles ?? [];
    const viewerIsAdmin = roles.some((r) =>
      ['admin', 'root', 'reviewer', 'editor'].includes(r),
    );
    const items = await this.deps.listComments.execute(
      jinyeId,
      c.get('user')?.user_id ?? null,
    );
    // Staging URL hanya untuk author komen / admin (sama detail Jinye).
    const wireOne = (item: JinyeComment): ReturnType<typeof toCommentWire> =>
      toCommentWire(item, {
        exposeStaging:
          !!user && (user.user_id === item.userId || viewerIsAdmin),
        includeReplies: false,
      });

    return c.json({
      data: items.map((item) => ({
        ...wireOne(item),
        replies: (item.replies ?? []).map(wireOne),
      })),
    });
  }

  async deleteComment(
    c: Context<{ Variables: AppVariables }>,
    _jinyeId: string,
    commentId: string,
  ) {
    const user = requireUser(c);
    await this.deps.deleteComment.execute({
      id: commentId,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: { ok: true as const } });
  }

  async updateComment(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    commentId: string,
    body: UpdateJinyeCommentBody,
  ) {
    const user = requireUser(c);
    const row = await this.deps.updateComment.execute({
      jinyeId,
      commentId,
      userId: user.user_id,
      body: body.body,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({
      data: toCommentWire(row, { exposeStaging: true }),
    });
  }

  async commentEditHistory(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    commentId: string,
  ) {
    const data = await this.deps.commentEditHistory.execute({
      jinyeId,
      commentId,
    });
    return c.json({ data });
  }

  async listLemmaLinks(c: Context<{ Variables: AppVariables }>, jinyeId: string) {
    const items = await this.deps.listLemmaLinks.execute(jinyeId);
    return c.json({ data: items.map(toLemmaLinkWire) });
  }

  async createLemmaLink(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    body: CreateJinyeLemmaLinkBody,
  ) {
    const user = requireUser(c);
    const row = await this.deps.createLemmaLink.execute({
      jinyeId,
      userId: user.user_id,
      start: body.start,
      end: body.end,
      wordId: body.word_id,
      commentId: body.comment_id ?? null,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toLemmaLinkWire(row) }, 201);
  }

  async proposeLemmaCorrection(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    linkId: string,
    body: ProposeJinyeLemmaCorrectionBody,
  ) {
    const user = requireUser(c);
    const row = await this.deps.proposeLemmaCorrection.execute({
      jinyeId,
      linkId,
      userId: user.user_id,
      wordId: body.word_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toLemmaLinkWire(row) });
  }

  async resolveLemmaCorrection(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    linkId: string,
    body: ResolveJinyeLemmaCorrectionBody,
  ) {
    const user = requireUser(c);
    const row = await this.deps.resolveLemmaCorrection.execute({
      jinyeId,
      linkId,
      reviewerId: user.user_id,
      action: body.action,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toLemmaLinkWire(row) });
  }

  async deleteLemmaLink(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    linkId: string,
  ) {
    const user = requireUser(c);
    const roles = user.roles ?? [];
    const isStaff = roles.some((r) =>
      ['admin', 'root', 'reviewer', 'editor', 'verifier'].includes(r),
    );
    await this.deps.deleteLemmaLink.execute({
      jinyeId,
      linkId,
      userId: user.user_id,
      isStaff,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: { ok: true as const } });
  }

  async promoteAskAnswer(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    commentId: string,
    body: PromoteJinyeAskAnswerBody | undefined,
  ) {
    const user = requireUser(c);
    const out = await this.deps.promoteAskAnswer.execute({
      jinyeId,
      commentId,
      actorId: user.user_id,
      roles: user.roles ?? [],
      body: body?.body,
      requestId: c.get('requestId') ?? null,
    });
    return c.json(
      {
        data: {
          comment_id: out.commentId,
          meaning_id: out.meaningId,
          word_id: out.wordId,
          body: out.body,
          is_verified: out.isVerified,
        },
      },
      200,
    );
  }

  async promoteExample(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    body: PromoteJinyeExampleBody,
  ) {
    const user = requireUser(c);
    const out = await this.deps.promoteExample.execute({
      jinyeId,
      userId: user.user_id,
      role: user.roles?.[0] ?? 'contributor',
      wordId: body.word_id,
      meaningId: body.meaning_id,
      includeAudio: body.include_audio === true,
      targetSentence: body.target_sentence,
      requestId: c.get('requestId') ?? null,
    });
    return c.json(
      {
        data: {
          example_id: out.exampleId,
          word_audio_id: out.wordAudioId,
          status: out.status,
          is_verified: out.isVerified,
        },
      },
      201,
    );
  }

  async promoteImage(
    c: Context<{ Variables: AppVariables }>,
    jinyeId: string,
    body: PromoteJinyeImageBody,
  ) {
    const user = requireUser(c);
    const out = await this.deps.promoteImage.execute({
      jinyeId,
      userId: user.user_id,
      role: user.roles ?? ['contributor'],
      wordId: body.word_id,
      imageUrls: body.image_urls,
      requestId: c.get('requestId') ?? null,
    });
    return c.json(
      {
        data: {
          images: out.images.map((i) => ({
            id: i.id,
            url: i.url,
            status: i.status,
            is_verified: i.isVerified,
          })),
        },
      },
      201,
    );
  }

  async update(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: UpdateJinyeBody,
  ) {
    const user = requireUser(c);
    const row = await this.deps.update.execute({
      id,
      userId: user.user_id,
      body: body.body,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toWire(row, { exposeStaging: true }) });
  }

  async editHistory(c: Context<{ Variables: AppVariables }>, id: string) {
    const data = await this.deps.editHistory.execute(id);
    return c.json({ data });
  }

  async repost(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    const row = await this.deps.repost.execute({
      jinyeId: id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toWire(row, { exposeStaging: true }) }, 201);
  }

  async unrepost(c: Context<{ Variables: AppVariables }>, id: string) {
    const user = requireUser(c);
    await this.deps.unrepost.execute({
      jinyeId: id,
      userId: user.user_id,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: { ok: true as const } });
  }

  async quote(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: QuoteJinyeBody,
  ) {
    const user = requireUser(c);
    const row = await this.deps.quote.execute({
      jinyeId: id,
      userId: user.user_id,
      quoteBody: body.quote_body,
      requestId: c.get('requestId') ?? null,
    });
    return c.json({ data: toWire(row, { exposeStaging: true }) }, 201);
  }
}

function toLemmaLinkWire(link: JinyeLemmaLink) {
  return {
    id: link.id,
    jinye_id: link.jinyeId,
    comment_id: link.commentId,
    start: link.start,
    end: link.end,
    word_id: link.wordId,
    lemma: link.lemma,
    status: link.status,
    source: link.source,
    proposed_word_id: link.proposedWordId,
    proposed_lemma: link.proposedLemma,
    proposed_by: link.proposedBy,
    created_at: link.createdAt.toISOString(),
  };
}
