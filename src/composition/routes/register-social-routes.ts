import { CreateJinyeCommentAudioUseCase } from '@/modules/jinye/application/use-cases/create-jinye-comment-audio.use-case';
import { AnswerJinyeAskUseCase } from '@/modules/jinye/application/use-cases/answer-jinye-ask.use-case';
/** Audit/images/bug + discussions, chat, pantun, jinye. */
import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppVariables } from '@/shared/types';
import * as di from '../container';
import { env } from "@/shared/config/env";
import { NotifyChatMentionsUseCase } from "@/modules/chat/application/use-cases/notify-chat-mentions.use-case";
import { db } from "@/shared/database/drizzle/client";
import { ListAuditLogsUseCase } from "@/modules/audit/application/use-cases/list-audit-logs.use-case";
import { AuditController } from "@/modules/audit/presentation/v1/audit.controller";
import { createAuditRoutes } from "@/modules/audit/presentation/v1/audit.routes";
import { CreateUploadCredentialsUseCase } from "@/modules/image/application/use-cases/create-upload-credentials.use-case";
import { ImageController } from "@/modules/image/presentation/v1/image.controller";
import { createImageRoutes } from "@/modules/image/presentation/v1/image.routes";
import { BugReportRepositoryImpl } from "@/modules/bug-report/infrastructure/bug-report.repository.impl";
import { CreateBugReportUseCase } from "@/modules/bug-report/application/use-cases/create-bug-report.use-case";
import { ListBugReportsUseCase } from "@/modules/bug-report/application/use-cases/list-bug-reports.use-case";
import { ResolveBugReportUseCase } from "@/modules/bug-report/application/use-cases/resolve-bug-report.use-case";
import { BugReportController } from "@/modules/bug-report/presentation/v1/bug-report.controller";
import { createBugReportRoutes } from "@/modules/bug-report/presentation/v1/bug-report.routes";
import { createCategorySuggestionModule } from "@/modules/category-suggestion/factories/category-suggestion.factory";
import {
  createAdminCategorySuggestionRoutes,
  createCategorySuggestionRoutes,
} from "@/modules/category-suggestion/presentation/v1/category-suggestion.routes";
import { createAdminBugReportRoutes } from "@/modules/bug-report/presentation/v1/admin-bug-report.routes";
import { DiscussionRepositoryImpl } from "@/modules/discussion/infrastructure/discussion.repository.impl";
import { CreateDiscussionUseCase } from "@/modules/discussion/application/use-cases/create-discussion.use-case";
import { ListPublishedDiscussionsUseCase } from "@/modules/discussion/application/use-cases/list-published-discussions.use-case";
import { ListMyDiscussionsUseCase } from "@/modules/discussion/application/use-cases/list-my-discussions.use-case";
import { GetDiscussionDetailUseCase } from "@/modules/discussion/application/use-cases/get-discussion-detail.use-case";
import { ListAdminDiscussionsUseCase } from "@/modules/discussion/application/use-cases/list-admin-discussions.use-case";
import { ApproveDiscussionUseCase } from "@/modules/discussion/application/use-cases/approve-discussion.use-case";
import { RejectDiscussionUseCase } from "@/modules/discussion/application/use-cases/reject-discussion.use-case";
import { TakedownDiscussionUseCase } from "@/modules/discussion/application/use-cases/takedown-discussion.use-case";
import { CreateDiscussionReplyUseCase } from "@/modules/discussion/application/use-cases/create-discussion-reply.use-case";
import { CreateDiscussionReplyAudioUseCase } from "@/modules/discussion/application/use-cases/create-discussion-reply-audio.use-case";
import { AttachDiscussionAudioUseCase } from "@/modules/discussion/application/use-cases/attach-discussion-audio.use-case";
import { DeleteDiscussionReplyUseCase } from "@/modules/discussion/application/use-cases/delete-discussion-reply.use-case";
import { DeleteDiscussionUseCase } from "@/modules/discussion/application/use-cases/delete-discussion.use-case";
import { UpdateDiscussionReplyUseCase } from "@/modules/discussion/application/use-cases/update-discussion-reply.use-case";
import { UpdateDiscussionUseCase } from "@/modules/discussion/application/use-cases/update-discussion.use-case";
import { GetDiscussionReplyEditHistoryUseCase } from "@/modules/discussion/application/use-cases/get-discussion-reply-edit-history.use-case";
import { GetDiscussionEditHistoryUseCase } from "@/modules/discussion/application/use-cases/get-discussion-edit-history.use-case";
import { PinDiscussionReplyUseCase } from "@/modules/discussion/application/use-cases/pin-discussion-reply.use-case";
import { TakedownDiscussionReplyUseCase } from "@/modules/discussion/application/use-cases/takedown-discussion-reply.use-case";
import { CreateDiscussionLemmaLinkUseCase } from "@/modules/discussion/application/use-cases/create-discussion-lemma-link.use-case";
import { ListDiscussionLemmaLinksUseCase } from "@/modules/discussion/application/use-cases/list-discussion-lemma-links.use-case";
import { ProposeDiscussionLemmaCorrectionUseCase } from "@/modules/discussion/application/use-cases/propose-discussion-lemma-correction.use-case";
import { ResolveDiscussionLemmaCorrectionUseCase } from "@/modules/discussion/application/use-cases/resolve-discussion-lemma-correction.use-case";
import { DeleteDiscussionLemmaLinkUseCase } from "@/modules/discussion/application/use-cases/delete-discussion-lemma-link.use-case";
import { DiscussionController } from "@/modules/discussion/presentation/v1/discussion.controller";
import { createDiscussionRoutes } from "@/modules/discussion/presentation/v1/discussion.routes";
import { createAdminDiscussionRoutes } from "@/modules/discussion/presentation/v1/admin-discussion.routes";
import { ChatRepositoryImpl } from "@/modules/chat/infrastructure/chat.repository.impl";
import { ChatReactionRepositoryImpl } from "@/modules/chat/infrastructure/chat-reaction.repository.impl";
import { ChatSupabaseMirrorService } from "@/modules/chat/infrastructure/chat-supabase-mirror";
import {
  CreateChatMessageUseCase,
  CreateChatVoiceNoteUseCase,
  DeleteChatMessageUseCase,
  EditChatMessageUseCase,
  GetChatCapabilitiesUseCase,
  ListChatMessagesUseCase,
  ListChatRevisionsUseCase,
  GetChatModerationSnapshotUseCase,
  SearchChatMessagesUseCase,
} from "@/modules/chat/application/use-cases/chat.use-cases";
import {
  DeleteChatReactionUseCase,
  ListChatReactorsUseCase,
  PutChatReactionUseCase,
} from "@/modules/chat/application/use-cases/chat-reaction.use-cases";
import {
  GetChatPingStatusUseCase,
  SendChatPingUseCase,
} from "@/modules/chat/application/use-cases/send-chat-ping.use-case";
import { ChatController } from "@/modules/chat/presentation/v1/chat.controller";
import { createChatRoutes } from "@/modules/chat/presentation/v1/chat.routes";
import { createChatAdminRoutes } from "@/modules/chat/presentation/v1/chat-admin.routes";
import { ListChatModerationSnapshotsUseCase } from "@/modules/chat/application/use-cases/list-chat-moderation-snapshots.use-case";
import { MintVoiceTokenUseCase } from "@/modules/voice/application/mint-voice-token.use-case";
import { ModerateVoiceUseCase } from "@/modules/voice/application/moderate-voice.use-case";
import { RecordVoiceRoomEventUseCase } from "@/modules/voice/application/record-voice-room-event.use-case";
import { VoiceRoomEventsRepository } from "@/modules/voice/infrastructure/voice-room-events.repository";
import { VoiceKickDenialRepository } from "@/modules/voice/infrastructure/voice-kick-denial.repository";
import { GetVoiceRoomSummaryUseCase } from "@/modules/voice/application/get-voice-room-summary.use-case";
import { assertVoiceRoomJoinAllowed } from "@/modules/voice/infrastructure/livekit-room-service";
import { VoiceController } from "@/modules/voice/presentation/v1/voice.controller";
import { createVoiceRoutes } from "@/modules/voice/presentation/v1/voice.routes";
import { PantunRepositoryImpl } from "@/modules/pantun/infrastructure/pantun.repository.impl";
import { PantunReactionRepositoryImpl } from "@/modules/pantun/infrastructure/pantun-reaction.repository.impl";
import { CommentReactionRepositoryImpl } from "@/modules/comment-reaction/infrastructure/comment-reaction.repository.impl";
import { CommentReactionTargetResolver } from "@/modules/comment-reaction/application/resolve-comment-reaction-target";
import {
  DeleteCommentReactionUseCase,
  GetCommentReactionSummaryUseCase,
  ListCommentReactorsUseCase,
  PutCommentReactionUseCase,
} from "@/modules/comment-reaction/application/use-cases/comment-reaction.use-cases";
import { CommentReactionController } from "@/modules/comment-reaction/presentation/v1/comment-reaction.controller";
import { createCommentReactionRoutes } from "@/modules/comment-reaction/presentation/v1/comment-reaction.routes";
import { PantunReportRepositoryImpl } from "@/modules/pantun-report/infrastructure/pantun-report.repository.impl";
import { SubmitPantunReportUseCase } from "@/modules/pantun-report/application/use-cases/submit-pantun-report.use-case";
import { ListPantunReportsUseCase } from "@/modules/pantun-report/application/use-cases/list-pantun-reports.use-case";
import { ResolvePantunReportUseCase } from "@/modules/pantun-report/application/use-cases/resolve-pantun-report.use-case";
import { PantunReportController } from "@/modules/pantun-report/presentation/v1/pantun-report.controller";
import {
  createPantunReportRoutes,
  createAdminPantunReportRoutes,
} from "@/modules/pantun-report/presentation/v1/pantun-report.routes";
// Ensiklopedia (artikel + kontribusi + komentar + laporan)
import { CreatePantunUseCase } from "@/modules/pantun/application/use-cases/create-pantun.use-case";
import { CreatePantunWithAudioUseCase } from "@/modules/pantun/application/use-cases/create-pantun-with-audio.use-case";
import { CreatePantunReplyUseCase } from "@/modules/pantun/application/use-cases/create-pantun-reply.use-case";
import { CreatePantunReplyWithAudioUseCase } from "@/modules/pantun/application/use-cases/create-pantun-reply-with-audio.use-case";
import { ListPublishedPantunsUseCase } from "@/modules/pantun/application/use-cases/list-published-pantuns.use-case";
import { GetPantunDetailUseCase } from "@/modules/pantun/application/use-cases/get-pantun-detail.use-case";
import { TakedownPantunUseCase } from "@/modules/pantun/application/use-cases/takedown-pantun.use-case";
import { TakedownPantunReplyUseCase } from "@/modules/pantun/application/use-cases/takedown-pantun-reply.use-case";
import { DeletePantunReplyUseCase } from "@/modules/pantun/application/use-cases/delete-pantun-reply.use-case";
import { UpdatePantunReplyUseCase } from "@/modules/pantun/application/use-cases/update-pantun-reply.use-case";
import { GetPantunReplyEditHistoryUseCase } from "@/modules/pantun/application/use-cases/get-pantun-reply-edit-history.use-case";
import { DeletePantunUseCase } from "@/modules/pantun/application/use-cases/delete-pantun.use-case";
import { ListAdminPantunsUseCase } from "@/modules/pantun/application/use-cases/list-admin-pantuns.use-case";
import { SearchPantunsUseCase } from "@/modules/pantun/application/use-cases/search-pantuns.use-case";
import {
  DeletePantunReactionUseCase,
  GetPantunReactionSummaryUseCase,
  ListPantunReactorsUseCase,
  PutPantunReactionUseCase,
} from "@/modules/pantun/application/use-cases/pantun-reaction.use-cases";
import { PantunController } from "@/modules/pantun/presentation/v1/pantun.controller";
import { createPantunRoutes } from "@/modules/pantun/presentation/v1/pantun.routes";
import { createAdminPantunRoutes } from "@/modules/pantun/presentation/v1/admin-pantun.routes";
import { JinyeRepositoryImpl } from "@/modules/jinye/infrastructure/jinye.repository.impl";
import { JinyeReactionRepositoryImpl } from "@/modules/jinye/infrastructure/jinye-reaction.repository.impl";
import {
  DeleteJinyeReactionUseCase,
  GetJinyeReactionSummaryUseCase,
  ListJinyeReactorsUseCase,
  PutJinyeReactionUseCase,
} from "@/modules/jinye/application/use-cases/jinye-reaction.use-cases";
import { CreateJinyeUseCase } from "@/modules/jinye/application/use-cases/create-jinye.use-case";
import { ListPublishedJinyeUseCase } from "@/modules/jinye/application/use-cases/list-published-jinye.use-case";
import { ListJinyeCirclesUseCase } from "@/modules/jinye/application/use-cases/list-jinye-circles.use-case";
import { RecordJinyeViewUseCase } from "@/modules/jinye/application/use-cases/record-jinye-view.use-case";
import { ListJinyeViewersUseCase } from "@/modules/jinye/application/use-cases/list-jinye-viewers.use-case";
import { CountJinyeViewersUseCase } from "@/modules/jinye/application/use-cases/count-jinye-viewers.use-case";
import { GetJinyeDetailUseCase } from "@/modules/jinye/application/use-cases/get-jinye-detail.use-case";
import { DeleteJinyeUseCase } from "@/modules/jinye/application/use-cases/delete-jinye.use-case";
import { UploadPublicImageUseCase } from "@/modules/public-image/application/use-cases/upload-public-image.use-case";
import { AttachJinyeAudioUseCase } from "@/modules/jinye/application/use-cases/attach-jinye-audio.use-case";
import { CreateJinyeCommentUseCase } from "@/modules/jinye/application/use-cases/create-jinye-comment.use-case";
import { ListJinyeCommentsUseCase } from "@/modules/jinye/application/use-cases/list-jinye-comments.use-case";
import { DeleteJinyeCommentUseCase } from "@/modules/jinye/application/use-cases/delete-jinye-comment.use-case";
import { UpdateJinyeCommentUseCase } from "@/modules/jinye/application/use-cases/update-jinye-comment.use-case";
import { GetJinyeCommentEditHistoryUseCase } from "@/modules/jinye/application/use-cases/get-jinye-comment-edit-history.use-case";
import { ArchiveJinyeUseCase } from "@/modules/jinye/application/use-cases/archive-jinye.use-case";
import { UnarchiveJinyeUseCase } from "@/modules/jinye/application/use-cases/unarchive-jinye.use-case";
import { PinJinyeUseCase } from "@/modules/jinye/application/use-cases/pin-jinye.use-case";
import { UnpinJinyeUseCase } from "@/modules/jinye/application/use-cases/unpin-jinye.use-case";
import { ListArchivedJinyeUseCase } from "@/modules/jinye/application/use-cases/list-archived-jinye.use-case";
import { CreateJinyeLemmaLinkUseCase } from "@/modules/jinye/application/use-cases/create-jinye-lemma-link.use-case";
import { ListJinyeLemmaLinksUseCase } from "@/modules/jinye/application/use-cases/list-jinye-lemma-links.use-case";
import { ProposeJinyeLemmaCorrectionUseCase } from "@/modules/jinye/application/use-cases/propose-jinye-lemma-correction.use-case";
import { ResolveJinyeLemmaCorrectionUseCase } from "@/modules/jinye/application/use-cases/resolve-jinye-lemma-correction.use-case";
import { DeleteJinyeLemmaLinkUseCase } from "@/modules/jinye/application/use-cases/delete-jinye-lemma-link.use-case";
import { PromoteJinyeImageUseCase } from "@/modules/jinye/application/use-cases/promote-jinye-image.use-case";
import { PromoteJinyeExampleUseCase } from "@/modules/jinye/application/use-cases/promote-jinye-example.use-case";
import { PromoteJinyeAskAnswerUseCase } from "@/modules/jinye/application/use-cases/promote-jinye-ask-answer.use-case";
import { VerifyMeaningUseCase } from "@/modules/word/application/use-cases/verify-meaning.use-case";
import { UpdateJinyeUseCase } from "@/modules/jinye/application/use-cases/update-jinye.use-case";
import { CreateTranslationUseCase } from "@/modules/translation/application/use-cases/create-translation.use-case";
import { ListTranslationsUseCase } from "@/modules/translation/application/use-cases/list-translations.use-case";
import { ResolveTranslationUseCase } from "@/modules/translation/application/use-cases/resolve-translation.use-case";
import { TranslationController } from "@/modules/translation/presentation/v1/translation.controller";
import { createTranslationRoutes } from "@/modules/translation/presentation/v1/translation.routes";
import { GetJinyeEditHistoryUseCase } from "@/modules/jinye/application/use-cases/get-jinye-edit-history.use-case";
import { RepostJinyeUseCase } from "@/modules/jinye/application/use-cases/repost-jinye.use-case";
import { UnrepostJinyeUseCase } from "@/modules/jinye/application/use-cases/unrepost-jinye.use-case";
import { QuoteJinyeUseCase } from "@/modules/jinye/application/use-cases/quote-jinye.use-case";
import { GetJinyeCreateQuotaUseCase } from "@/modules/jinye/application/use-cases/get-jinye-create-quota.use-case";
import { ListAdminJinyeUseCase } from "@/modules/jinye/application/use-cases/list-admin-jinye.use-case";
import { TakedownJinyeUseCase } from "@/modules/jinye/application/use-cases/takedown-jinye.use-case";
import { TakedownJinyeCommentUseCase } from "@/modules/jinye/application/use-cases/takedown-jinye-comment.use-case";
import { JinyeController } from "@/modules/jinye/presentation/v1/jinye.controller";
import { createJinyeRoutes } from "@/modules/jinye/presentation/v1/jinye.routes";
import { createAdminJinyeRoutes } from "@/modules/jinye/presentation/v1/admin-jinye.routes";
import { JinyeReportRepositoryImpl } from "@/modules/jinye-report/infrastructure/jinye-report.repository.impl";
import { SubmitJinyeReportUseCase } from "@/modules/jinye-report/application/use-cases/submit-jinye-report.use-case";
import { ListJinyeReportsUseCase } from "@/modules/jinye-report/application/use-cases/list-jinye-reports.use-case";
import { ResolveJinyeReportUseCase } from "@/modules/jinye-report/application/use-cases/resolve-jinye-report.use-case";
import { JinyeReportController } from "@/modules/jinye-report/presentation/v1/jinye-report.controller";
import {
  createAdminJinyeReportRoutes,
  createJinyeReportRoutes,
} from "@/modules/jinye-report/presentation/v1/jinye-report.routes";
import { ContentReportRepositoryImpl } from "@/modules/content-report/infrastructure/content-report.repository.impl";
import { SubmitContentReportUseCase } from "@/modules/content-report/application/use-cases/submit-content-report.use-case";
import { ListContentReportsUseCase } from "@/modules/content-report/application/use-cases/list-content-reports.use-case";
import { ResolveContentReportUseCase } from "@/modules/content-report/application/use-cases/resolve-content-report.use-case";
import { ContentReportController } from "@/modules/content-report/presentation/v1/content-report.controller";
import {
  createAdminContentReportRoutes,
  createContentReportRoutes,
} from "@/modules/content-report/presentation/v1/content-report.routes";
import { ListHashtagTimelineUseCase } from "@/modules/hashtag/application/list-hashtag-timeline.use-case";
import { ListHashtagTrendingUseCase } from "@/modules/hashtag/application/list-hashtag-trending.use-case";
import { HashtagTimelineRepositoryImpl } from "@/modules/hashtag/infrastructure/hashtag-timeline.repository.impl";
import { HashtagTrendingRepositoryImpl } from "@/modules/hashtag/infrastructure/hashtag-trending.repository.impl";
import { HashtagController } from "@/modules/hashtag/presentation/v1/hashtag.controller";
import { createHashtagRoutes } from "@/modules/hashtag/presentation/v1/hashtag.routes";
import { HubSearchUseCase } from "@/modules/hub-search/application/hub-search.use-case";
import { HubSearchRepositoryImpl } from "@/modules/hub-search/infrastructure/hub-search.repository.impl";
import { HubSearchController } from "@/modules/hub-search/presentation/v1/hub-search.controller";
import { createHubSearchRoutes } from "@/modules/hub-search/presentation/v1/hub-search.routes";
import { SuggestMentionUsersUseCase } from "@/modules/user/application/use-cases/suggest-mention-users.use-case";
import { BekesahRepositoryImpl } from "@/modules/bekesah/infrastructure/bekesah.repository.impl";
import { BekesahCommentRepositoryImpl } from "@/modules/bekesah/infrastructure/bekesah-comment.repository.impl";
import { BekesahReactionRepositoryImpl } from "@/modules/bekesah/infrastructure/bekesah-reaction.repository.impl";
import { CreateBekesahUseCase } from "@/modules/bekesah/application/use-cases/create-bekesah.use-case";
import { CreateBekesahCommentUseCase } from "@/modules/bekesah/application/use-cases/create-bekesah-comment.use-case";
import { ListBekesahCommentsUseCase } from "@/modules/bekesah/application/use-cases/list-bekesah-comments.use-case";
import { DeleteBekesahCommentUseCase } from "@/modules/bekesah/application/use-cases/delete-bekesah-comment.use-case";
import {
  DeleteBekesahReactionUseCase,
  GetBekesahReactionSummaryUseCase,
  PutBekesahReactionUseCase,
} from "@/modules/bekesah/application/use-cases/bekesah-reaction.use-cases";
import { RepostBekesahUseCase } from "@/modules/bekesah/application/use-cases/repost-bekesah.use-case";
import { UnrepostBekesahUseCase } from "@/modules/bekesah/application/use-cases/unrepost-bekesah.use-case";
import { ListFollowingBekesahUseCase } from "@/modules/bekesah/application/use-cases/list-following-bekesah.use-case";
import { GetBekesahDetailUseCase } from "@/modules/bekesah/application/use-cases/get-bekesah-detail.use-case";
import { DeleteBekesahUseCase } from "@/modules/bekesah/application/use-cases/delete-bekesah.use-case";
import { ListUserBekesahUseCase } from "@/modules/bekesah/application/use-cases/list-user-bekesah.use-case";
import { BekesahController } from "@/modules/bekesah/presentation/v1/bekesah.controller";
import {
  createBekesahRoutes,
  createUserBekesahRoutes,
} from "@/modules/bekesah/presentation/v1/bekesah.routes";
import { SearchWordsUseCase } from "@/modules/word/application/use-cases/search-words.use-case";

export function registerSocialRoutes(app: OpenAPIHono<{ Variables: AppVariables }>): void {
  const indexHashtags = di.indexHashtags;
  // Audit log - hanya admin & root (Section 21)
  const auditController = new AuditController({
    listAuditLogs: new ListAuditLogsUseCase(di.auditRepo),
  });
  app.route(
    "/api/v1/admin/audit-logs",
    createAuditRoutes({ controller: auditController, authenticate: di.authenticate }),
  );

  // Image provider - wrapper ImageKit via ImageStoragePort (Section 8);
  // di.imageStorage sudah di-instantiate di atas (dipakai di.wordController juga)
  const imageController = new ImageController({
    createUploadCredentials: new CreateUploadCredentialsUseCase({
      imageStorage: di.imageStorage,
      defaultFolder: "/words",
    }),
  });
  app.route(
    "/api/v1/admin/images/upload-token",
    createImageRoutes({
      controller: imageController,
      authenticate: di.authenticate,
      requireApprovedClient: di.requireContributeWriteClient,
    }),
  );

  const bugReportRepo = new BugReportRepositoryImpl(db);
  const bugReportController = new BugReportController({
    create: new CreateBugReportUseCase(
      bugReportRepo,
      di.auditRepo,
      di.explorationGroupNotifier,
    ),
    list: new ListBugReportsUseCase(bugReportRepo),
    resolve: new ResolveBugReportUseCase(bugReportRepo, di.auditRepo),
    imageController,
  });
  app.route(
    "/api/v1/bug-reports",
    createBugReportRoutes({
      controller: bugReportController,
      optionalAuthenticate: di.optionalAuthenticate,
      authenticate: di.authenticate,
    }),
  );
  const categorySuggestionModule = createCategorySuggestionModule({
    db,
    auditRepo: di.auditRepo,
  });
  app.route(
    "/api/v1/category-suggestions",
    createCategorySuggestionRoutes({
      controller: categorySuggestionModule.controller,
      optionalAuthenticate: di.optionalAuthenticate,
    }),
  );
  app.route(
    "/api/v1/admin/category-suggestions",
    createAdminCategorySuggestionRoutes({
      controller: categorySuggestionModule.controller,
      authenticate: di.authenticate,
    }),
  );

  app.route(
    "/api/v1/admin/bug-reports",
    createAdminBugReportRoutes({ controller: bugReportController, authenticate: di.authenticate }),
  );

  const discussionRepo = new DiscussionRepositoryImpl(db);
  const discussionController = new DiscussionController({
    create: new CreateDiscussionUseCase(
      discussionRepo,
      di.auditRepo,
      di.publicImageStorage,
      di.imageStorage,
      di.activityEvents,
      di.recordAbuseSignal,
      di.commentBlocklistRepo,
      indexHashtags,
    ),
    listPublished: new ListPublishedDiscussionsUseCase(discussionRepo, di.voteRepo),
    listMine: new ListMyDiscussionsUseCase(discussionRepo),
    getDetail: new GetDiscussionDetailUseCase(
      discussionRepo,
      di.voteRepo,
      di.userBlockRepo,
    ),
    listAdmin: new ListAdminDiscussionsUseCase(discussionRepo),
    approve: new ApproveDiscussionUseCase(
      discussionRepo,
      di.publicImageStorage,
      di.imageStorage,
      di.auditRepo,
      di.recordInbox,
      di.activityEvents,
    ),
    reject: new RejectDiscussionUseCase(
      discussionRepo,
      di.imageStorage,
      di.auditRepo,
      di.recordInbox,
      di.pronunciationStorage,
    ),
    takedown: new TakedownDiscussionUseCase(
      discussionRepo,
      di.auditRepo,
      di.recordInbox,
      di.pronunciationStorage,
      indexHashtags,
    ),
    createReply: new CreateDiscussionReplyUseCase(
      discussionRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.userRepo,
      di.recordInbox,
      di.notifyUser,
      di.discussionReplyPushCooldown,
      di.recordAbuseSignal,
      di.stickerRepo,
      di.userBlockRepo,
      indexHashtags,
    ),
    createReplyAudio: new CreateDiscussionReplyAudioUseCase(
      discussionRepo,
      di.pronunciationStorage,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.userRepo,
      di.recordInbox,
      di.notifyUser,
      di.discussionReplyPushCooldown,
      di.recordAbuseSignal,
      di.userBlockRepo,
      indexHashtags,
    ),
    attachAudio: new AttachDiscussionAudioUseCase(
      discussionRepo,
      di.pronunciationStorage,
      di.auditRepo,
    ),
    deleteReply: new DeleteDiscussionReplyUseCase(
      discussionRepo,
      di.auditRepo,
      di.pronunciationStorage,
      indexHashtags,
    ),
    updateReply: new UpdateDiscussionReplyUseCase(
      discussionRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      indexHashtags,
    ),
    replyEditHistory: new GetDiscussionReplyEditHistoryUseCase(discussionRepo),
    update: new UpdateDiscussionUseCase(
      discussionRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      indexHashtags,
    ),
    delete: new DeleteDiscussionUseCase(
      discussionRepo,
      di.auditRepo,
      di.pronunciationStorage,
      indexHashtags,
    ),
    editHistory: new GetDiscussionEditHistoryUseCase(discussionRepo),
    pinReply: new PinDiscussionReplyUseCase(discussionRepo, di.auditRepo),
    takedownReply: new TakedownDiscussionReplyUseCase(
      discussionRepo,
      di.auditRepo,
      indexHashtags,
    ),
    createLemmaLink: new CreateDiscussionLemmaLinkUseCase(
      discussionRepo,
      di.wordRepo,
      di.auditRepo,
    ),
    listLemmaLinks: new ListDiscussionLemmaLinksUseCase(discussionRepo),
    proposeLemmaCorrection: new ProposeDiscussionLemmaCorrectionUseCase(
      discussionRepo,
      di.wordRepo,
      di.auditRepo,
    ),
    resolveLemmaCorrection: new ResolveDiscussionLemmaCorrectionUseCase(
      discussionRepo,
      di.auditRepo,
    ),
    deleteLemmaLink: new DeleteDiscussionLemmaLinkUseCase(
      discussionRepo,
      di.auditRepo,
    ),
    imageController,
  });
  app.route(
    "/api/v1/discussions",
    createDiscussionRoutes({
      controller: discussionController,
      authenticate: di.authenticate,
      optionalAuthenticate: di.optionalAuthenticate,
      requireApprovedClient: di.requireDiscussionWriteClient,
      requireLegalConsent: di.requireLegalConsent,
      onUgcRateLimited: di.onUgcRateLimited,
    }),
  );
  app.route(
    "/api/v1/admin/discussions",
    createAdminDiscussionRoutes({
      controller: discussionController,
      authenticate: di.authenticate,
    }),
  );

  // Chat publik F1a + F1b voice note (teks/stiker/VN/reply/edit/tombstone).
  const chatRepo = new ChatRepositoryImpl(db);
  const chatMirror = new ChatSupabaseMirrorService();
  const chatReactionRepo = new ChatReactionRepositoryImpl(db);
  const chatMentions = new NotifyChatMentionsUseCase(
    di.userRepo,
    di.recordInbox,
    di.notifyUser,
    di.notificationPushCooldownRepo,
    di.notificationRepo,
  );
  const chatController = new ChatController(
    new GetChatCapabilitiesUseCase(di.appSettingsRepo),
    new ListChatMessagesUseCase(chatRepo),
    new SearchChatMessagesUseCase(chatRepo),
    new CreateChatMessageUseCase(
      chatRepo,
      di.userRepo,
      di.commentBlocklistRepo,
      chatMirror,
      di.stickerRepo,
      di.recordAbuseSignal,
      chatMentions,
      di.userBlockRepo,
      indexHashtags,
    ),
    new CreateChatVoiceNoteUseCase(
      chatRepo,
      di.userRepo,
      di.pronunciationStorage,
      chatMirror,
      di.userBlockRepo,
    ),
    new EditChatMessageUseCase(
      chatRepo,
      di.commentBlocklistRepo,
      chatMirror,
      di.recordAbuseSignal,
      chatMentions,
      indexHashtags,
    ),
    new DeleteChatMessageUseCase(
      chatRepo,
      chatMirror,
      di.pronunciationStorage,
      chatMentions,
      indexHashtags,
    ),
    new ListChatRevisionsUseCase(chatRepo),
    new GetChatPingStatusUseCase(chatRepo),
    new SendChatPingUseCase(
      chatRepo,
      di.userRepo,
      chatMirror,
      di.activityEvents,
      di.explorationGroupNotifier,
    ),
    chatReactionRepo,
    new PutChatReactionUseCase(
      chatRepo,
      chatReactionRepo,
      chatMirror,
      di.activityEvents,
      di.userBlockRepo,
      {
        inbox: di.recordInbox,
        notifyUser: di.notifyUser,
        userRepo: di.userRepo,
      },
    ),
    new DeleteChatReactionUseCase(
      chatRepo,
      chatReactionRepo,
      chatMirror,
      di.activityEvents,
    ),
    new ListChatReactorsUseCase(chatRepo, chatReactionRepo),
  );
  app.route(
    "/api/v1/admin/chat",
    createChatAdminRoutes({
      getSnapshot: new GetChatModerationSnapshotUseCase(chatRepo, di.auditRepo),
      listDeleted: new ListChatModerationSnapshotsUseCase(chatRepo, di.auditRepo),
      authenticate: di.authenticate,
    }),
  );
  app.route(
    "/api/v1/chat",
    createChatRoutes({
      controller: chatController,
      authenticate: di.authenticate,
      optionalAuthenticate: di.optionalAuthenticate,
      requireApprovedClient: di.requireDiscussionWriteClient,
      requireLegalConsent: di.requireLegalConsent,
      onUgcRateLimited: di.onUgcRateLimited,
    }),
  );

  // Voice room LiveKit (experimental): mint JWT pendek untuk mobile.
  const voiceRoomEventsRepo = new VoiceRoomEventsRepository(db);
  const voiceKickDenialRepo = new VoiceKickDenialRepository(db);
  const voiceController = new VoiceController(
    new MintVoiceTokenUseCase(
      di.appSettingsRepo,
      di.userRepo,
      assertVoiceRoomJoinAllowed,
      voiceKickDenialRepo,
    ),
    new RecordVoiceRoomEventUseCase(
      voiceRoomEventsRepo,
      chatRepo,
      chatMirror,
      di.userRepo,
    ),
    new GetVoiceRoomSummaryUseCase(di.appSettingsRepo, di.userRepo),
    new ModerateVoiceUseCase(di.userRepo, voiceKickDenialRepo),
  );
  app.route(
    "/api/v1/voice",
    createVoiceRoutes({
      controller: voiceController,
      authenticate: di.authenticate,
      requireApprovedClient: di.requireDiscussionWriteClient,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );

  const pantunRepo = new PantunRepositoryImpl(db);
  const pantunReactionRepo = new PantunReactionRepositoryImpl(db);
  const createPantunReply = new CreatePantunReplyUseCase(
    pantunRepo,
    di.auditRepo,
    di.commentBlocklistRepo,
    di.recordAbuseSignal,
    di.activityEvents,
    di.userRepo,
    di.recordInbox,
    di.notifyUser,
    di.pantunReplyPushCooldown,
    di.userBlockRepo,
    indexHashtags,
  );
  const pantunController = new PantunController({
    create: new CreatePantunUseCase(
      pantunRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      indexHashtags,
    ),
    createWithAudio: new CreatePantunWithAudioUseCase(
      pantunRepo,
      di.pronunciationStorage,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      indexHashtags,
    ),
    createReply: createPantunReply,
    createReplyWithAudio: new CreatePantunReplyWithAudioUseCase(
      createPantunReply,
      di.pronunciationStorage,
    ),
    listPublished: new ListPublishedPantunsUseCase(
      pantunRepo,
      pantunReactionRepo,
    ),
    getDetail: new GetPantunDetailUseCase(
      pantunRepo,
      pantunReactionRepo,
      di.userBlockRepo,
    ),
    getReactionSummary: new GetPantunReactionSummaryUseCase(
      pantunRepo,
      pantunReactionRepo,
    ),
    putReaction: new PutPantunReactionUseCase(
      pantunRepo,
      pantunReactionRepo,
      di.activityEvents,
      di.userBlockRepo,
      {
        inbox: di.recordInbox,
        notifyUser: di.notifyUser,
        userRepo: di.userRepo,
        pushCooldown: di.pantunReactPushCooldown,
      },
    ),
    deleteReaction: new DeletePantunReactionUseCase(
      pantunRepo,
      pantunReactionRepo,
      di.activityEvents,
    ),
    listReactors: new ListPantunReactorsUseCase(pantunRepo, pantunReactionRepo),
    takedown: new TakedownPantunUseCase(
      pantunRepo,
      di.auditRepo,
      di.pronunciationStorage,
      indexHashtags,
    ),
    takedownReply: new TakedownPantunReplyUseCase(
      pantunRepo,
      di.auditRepo,
      di.pronunciationStorage,
      indexHashtags,
    ),
    deleteReply: new DeletePantunReplyUseCase(
      pantunRepo,
      di.auditRepo,
      di.pronunciationStorage,
      indexHashtags,
    ),
    updateReply: new UpdatePantunReplyUseCase(
      pantunRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      indexHashtags,
    ),
    getReplyEditHistory: new GetPantunReplyEditHistoryUseCase(pantunRepo),
    deletePantun: new DeletePantunUseCase(
      pantunRepo,
      di.auditRepo,
      di.pronunciationStorage,
      indexHashtags,
    ),
    listAdmin: new ListAdminPantunsUseCase(pantunRepo),
    search: new SearchPantunsUseCase(pantunRepo),
  });
  const pantunReportRepo = new PantunReportRepositoryImpl(db);
  const pantunReportController = new PantunReportController({
    submit: new SubmitPantunReportUseCase(
      pantunReportRepo,
      pantunRepo,
      di.auditRepo,
      di.explorationGroupNotifier,
      di.reportGroupCooldown,
    ),
    list: new ListPantunReportsUseCase(pantunReportRepo),
    resolve: new ResolvePantunReportUseCase(
      pantunReportRepo,
      new TakedownPantunUseCase(
        pantunRepo,
        di.auditRepo,
        di.pronunciationStorage,
        indexHashtags,
      ),
      new TakedownPantunReplyUseCase(
        pantunRepo,
        di.auditRepo,
        di.pronunciationStorage,
        indexHashtags,
      ),
      di.auditRepo,
    ),
  });
  // Didaftarkan SEBELUM route pantun: literal /reports harus menang dari /:id.
  app.route(
    "/api/v1/pantuns",
    createPantunReportRoutes({
      controller: pantunReportController,
      authenticate: di.authenticate,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );
  app.route(
    "/api/v1/pantuns",
    createPantunRoutes({
      controller: pantunController,
      authenticate: di.authenticate,
      optionalAuthenticate: di.optionalAuthenticate,
      requireApprovedClient: di.requirePantunWriteClient,
      requireLegalConsent: di.requireLegalConsent,
      onUgcRateLimited: di.onUgcRateLimited,
    }),
  );
  app.route(
    "/api/v1/admin/pantuns",
    createAdminPantunRoutes({
      controller: pantunController,
      authenticate: di.authenticate,
    }),
  );
  app.route(
    "/api/v1/admin/pantun-reports",
    createAdminPantunReportRoutes({
      controller: pantunReportController,
      authenticate: di.authenticate,
    }),
  );

  const commentReactionRepo = new CommentReactionRepositoryImpl(db);
  const commentReactionResolver = new CommentReactionTargetResolver(db);
  const commentReactionController = new CommentReactionController({
    getSummary: new GetCommentReactionSummaryUseCase(
      commentReactionResolver,
      commentReactionRepo,
    ),
    putReaction: new PutCommentReactionUseCase(
      commentReactionResolver,
      commentReactionRepo,
      di.activityEvents,
      di.userBlockRepo,
      {
        inbox: di.recordInbox,
        notifyUser: di.notifyUser,
        userRepo: di.userRepo,
      },
    ),
    deleteReaction: new DeleteCommentReactionUseCase(
      commentReactionResolver,
      commentReactionRepo,
      di.activityEvents,
    ),
    listReactors: new ListCommentReactorsUseCase(
      commentReactionResolver,
      commentReactionRepo,
    ),
    reactions: commentReactionRepo,
  });
  app.route(
    "/api/v1/comment-reactions",
    createCommentReactionRoutes({
      controller: commentReactionController,
      authenticate: di.authenticate,
      optionalAuthenticate: di.optionalAuthenticate,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );

  // ------------------------------------------------------------------
  // Jinye: status singkat (teks / foto / voice). Post-moderation.
  const jinyeRepo = new JinyeRepositoryImpl(db);
  const jinyeReactionRepo = new JinyeReactionRepositoryImpl(db);
  const translationController = new TranslationController({
    create: new CreateTranslationUseCase(
      di.translationRepo,
      jinyeRepo,
      di.auditRepo,
      di.wordRepo,
    ),
    list: new ListTranslationsUseCase(di.translationRepo),
    resolve: new ResolveTranslationUseCase(di.translationRepo, di.auditRepo, di.wordRepo),
  });
  app.route(
    "/api/v1/translations",
    createTranslationRoutes({
      controller: translationController,
      authenticate: di.authenticate,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );
  const takedownJinye = new TakedownJinyeUseCase(
    jinyeRepo,
    di.auditRepo,
    di.wordRepo,
    di.publicImageStorage,
    indexHashtags,
  );
  const takedownJinyeComment = new TakedownJinyeCommentUseCase(
    jinyeRepo,
    di.auditRepo,
    indexHashtags,
  );
  const jinyeReportRepo = new JinyeReportRepositoryImpl(db);
  const jinyeReportController = new JinyeReportController({
    submit: new SubmitJinyeReportUseCase(
      jinyeReportRepo,
      jinyeRepo,
      di.auditRepo,
      di.explorationGroupNotifier,
      di.reportGroupCooldown,
    ),
    list: new ListJinyeReportsUseCase(jinyeReportRepo),
    resolve: new ResolveJinyeReportUseCase(
      jinyeReportRepo,
      takedownJinye,
      takedownJinyeComment,
      di.auditRepo,
    ),
  });
  // /reports sebelum /:id
  app.route(
    "/api/v1/jinye",
    createJinyeReportRoutes({
      controller: jinyeReportController,
      authenticate: di.authenticate,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );
  const answerJinyeAsk = new AnswerJinyeAskUseCase(
    {
      findLanguageIdByCode: (code) => di.wordRepo.findLanguageIdByCode(code),
      findActiveByLemma: (languageId, lemma) =>
        di.wordRepo.findActiveByLemma(languageId, lemma),
      listPublishedDefinitions: (wordId) =>
        jinyeRepo.listPublishedMeaningDefinitions(wordId),
      listVerifiedDefinitions: (wordId) =>
        jinyeRepo.listVerifiedMeaningDefinitions(wordId),
      findMeaningByDefinition: (wordId, definition) =>
        jinyeRepo.findMeaningByDefinition(wordId, definition),
      republishRejected: (wordId) => jinyeRepo.republishRejectedWord(wordId),
    },
    {
      countUserAskAnswers: (jinyeId, userId) =>
        jinyeRepo.countUserAskAnswers(jinyeId, userId),
      insertAskAnswer: (input) => jinyeRepo.insertAskAnswer(input),
      setAskWordId: (jinyeId, wordId) => jinyeRepo.setAskWordId(jinyeId, wordId),
      rejectUnverifiedMeaning: (meaningId) =>
        jinyeRepo.rejectUnverifiedMeaning(meaningId),
    },
    di.createWordUseCase,
    di.addMeaningUseCase,
  );
  const jinyeController = new JinyeController({
    create: new CreateJinyeUseCase(
      jinyeRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      env.IMAGEKIT_URL_ENDPOINT,
      di.userRepo,
      di.recordInbox,
      di.notifyUser,
      di.userBlockRepo,
      indexHashtags,
      {
        findActiveLemmaForCensor: async (normalizedLemma) => {
          const languageId = await di.wordRepo.findLanguageIdByCode('SBS');
          if (!languageId) return null;
          const hit = await di.wordRepo.findActiveByLemma(
            languageId,
            normalizedLemma,
          );
          if (!hit) return null;
          const word = await di.wordRepo.findById(hit.id);
          return {
            id: hit.id,
            status: hit.status,
            usageLabels: word?.usageLabels ?? [],
          };
        },
      },
    ),
    getCreateQuota: new GetJinyeCreateQuotaUseCase(jinyeRepo),
    listPublished: new ListPublishedJinyeUseCase(jinyeRepo, di.userRepo),
    listCircles: new ListJinyeCirclesUseCase(jinyeRepo),
    recordView: new RecordJinyeViewUseCase(jinyeRepo),
    listViewers: new ListJinyeViewersUseCase(jinyeRepo),
    countViewers: new CountJinyeViewersUseCase(jinyeRepo),
    listAskAnswers: (jinyeId: string) => jinyeRepo.listAskAnswers(jinyeId),
    previewAsk: (lemma: string) => answerJinyeAsk.preview(lemma),
    getDetail: new GetJinyeDetailUseCase(
      jinyeRepo,
      di.userBlockRepo,
      di.jinyeAuthorMuteRepo,
    ),
    deleteJinye: new DeleteJinyeUseCase(
      jinyeRepo,
      di.auditRepo,
      di.wordRepo,
      di.translationRepo,
      di.publicImageStorage,
      indexHashtags,
    ),
    attachAudio: new AttachJinyeAudioUseCase(
      jinyeRepo,
      di.pronunciationStorage,
      di.auditRepo,
    ),
    uploadImage: new UploadPublicImageUseCase(di.publicImageStorage),
    createComment: new CreateJinyeCommentUseCase(
      jinyeRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      di.userRepo,
      di.recordInbox,
      di.notifyUser,
      di.stickerRepo,
      env.IMAGEKIT_URL_ENDPOINT,
      di.userBlockRepo,
      answerJinyeAsk,
      indexHashtags,
    ),
    createCommentAudio: new CreateJinyeCommentAudioUseCase(
      jinyeRepo,
      di.pronunciationStorage,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      di.userBlockRepo,
      indexHashtags,
    ),
    listComments: new ListJinyeCommentsUseCase(jinyeRepo),
    deleteComment: new DeleteJinyeCommentUseCase(
      jinyeRepo,
      di.auditRepo,
      indexHashtags,
    ),
    updateComment: new UpdateJinyeCommentUseCase(
      jinyeRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      indexHashtags,
    ),
    commentEditHistory: new GetJinyeCommentEditHistoryUseCase(jinyeRepo),
    archive: new ArchiveJinyeUseCase(
      jinyeRepo,
      di.auditRepo,
      di.wordRepo,
      di.translationRepo,
      di.publicImageStorage,
      indexHashtags,
    ),
    unarchive: new UnarchiveJinyeUseCase(jinyeRepo, di.auditRepo, indexHashtags),
    pin: new PinJinyeUseCase(jinyeRepo, di.auditRepo),
    unpin: new UnpinJinyeUseCase(jinyeRepo, di.auditRepo),
    listArchived: new ListArchivedJinyeUseCase(jinyeRepo),
    createLemmaLink: new CreateJinyeLemmaLinkUseCase(
      jinyeRepo,
      di.wordRepo,
      di.auditRepo,
    ),
    listLemmaLinks: new ListJinyeLemmaLinksUseCase(jinyeRepo),
    proposeLemmaCorrection: new ProposeJinyeLemmaCorrectionUseCase(
      jinyeRepo,
      di.wordRepo,
      di.auditRepo,
    ),
    resolveLemmaCorrection: new ResolveJinyeLemmaCorrectionUseCase(
      jinyeRepo,
      di.auditRepo,
    ),
    deleteLemmaLink: new DeleteJinyeLemmaLinkUseCase(jinyeRepo, di.auditRepo),
    promoteExample: new PromoteJinyeExampleUseCase(
      jinyeRepo,
      di.wordRepo,
      di.auditRepo,
    ),
    promoteAskAnswer: new PromoteJinyeAskAnswerUseCase(
      jinyeRepo,
      new VerifyMeaningUseCase(di.wordRepo, di.auditRepo),
      di.auditRepo,
    ),
    promoteImage: new PromoteJinyeImageUseCase(
      jinyeRepo,
      di.wordRepo,
      di.publicImageStorage,
      di.auditRepo,
      env.IMAGEKIT_URL_ENDPOINT,
    ),
    update: new UpdateJinyeUseCase(
      jinyeRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      indexHashtags,
    ),
    editHistory: new GetJinyeEditHistoryUseCase(jinyeRepo),
    repost: new RepostJinyeUseCase(
      jinyeRepo,
      di.auditRepo,
      di.activityEvents,
      di.userBlockRepo,
      indexHashtags,
    ),
    unrepost: new UnrepostJinyeUseCase(jinyeRepo, di.auditRepo, di.activityEvents),
    quote: new QuoteJinyeUseCase(
      jinyeRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      di.userBlockRepo,
      indexHashtags,
    ),
    listAdmin: new ListAdminJinyeUseCase(jinyeRepo, di.userRepo),
    takedown: takedownJinye,
    takedownComment: takedownJinyeComment,
    imageController,
    getReactionSummary: new GetJinyeReactionSummaryUseCase(
      jinyeRepo,
      jinyeReactionRepo,
    ),
    putReaction: new PutJinyeReactionUseCase(
      jinyeRepo,
      jinyeReactionRepo,
      di.activityEvents,
      di.userBlockRepo,
      {
        userRepo: di.userRepo,
        inbox: di.recordInbox,
        notifyUser: di.notifyUser,
        pushCooldown: di.jinyeReactPushCooldown,
      },
    ),
    deleteReaction: new DeleteJinyeReactionUseCase(
      jinyeRepo,
      jinyeReactionRepo,
      di.activityEvents,
    ),
    listReactors: new ListJinyeReactorsUseCase(jinyeRepo, jinyeReactionRepo),
  });
  app.route(
    "/api/v1/jinye",
    createJinyeRoutes({
      controller: jinyeController,
      authenticate: di.authenticate,
      softAuth: di.softAuthenticate,
      requireApprovedClient: di.requirePantunWriteClient,
      requireLegalConsent: di.requireLegalConsent,
      onUgcRateLimited: di.onUgcRateLimited,
    }),
  );

  const bekesahRepo = new BekesahRepositoryImpl(db);
  const bekesahCommentRepo = new BekesahCommentRepositoryImpl(db);
  const bekesahReactionRepo = new BekesahReactionRepositoryImpl(db);
  const bekesahController = new BekesahController({
    create: new CreateBekesahUseCase(
      bekesahRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      {
        follows: di.userFollowRepo,
        blocks: di.userBlockRepo,
        users: di.userRepo,
        inbox: di.recordInbox,
        push: di.notifyUser,
      },
      indexHashtags,
    ),
    listFollowing: new ListFollowingBekesahUseCase(bekesahRepo),
    getDetail: new GetBekesahDetailUseCase(bekesahRepo),
    deleteBekesah: new DeleteBekesahUseCase(
      bekesahRepo,
      di.auditRepo,
      indexHashtags,
    ),
    listByUser: new ListUserBekesahUseCase(
      bekesahRepo,
      di.userRepo,
      di.userBlockRepo,
    ),
    createComment: new CreateBekesahCommentUseCase(
      bekesahRepo,
      bekesahCommentRepo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      di.userBlockRepo,
    ),
    listComments: new ListBekesahCommentsUseCase(bekesahRepo, bekesahCommentRepo),
    deleteComment: new DeleteBekesahCommentUseCase(
      bekesahRepo,
      bekesahCommentRepo,
      di.auditRepo,
    ),
    getReactions: new GetBekesahReactionSummaryUseCase(
      bekesahRepo,
      bekesahCommentRepo,
      bekesahReactionRepo,
    ),
    putReaction: new PutBekesahReactionUseCase(
      bekesahRepo,
      bekesahCommentRepo,
      bekesahReactionRepo,
      di.activityEvents,
      di.userBlockRepo,
    ),
    deleteReaction: new DeleteBekesahReactionUseCase(
      bekesahRepo,
      bekesahCommentRepo,
      bekesahReactionRepo,
      di.activityEvents,
    ),
    repost: new RepostBekesahUseCase(
      bekesahRepo,
      di.auditRepo,
      di.activityEvents,
      di.userBlockRepo,
    ),
    unrepost: new UnrepostBekesahUseCase(
      bekesahRepo,
      di.auditRepo,
      di.activityEvents,
    ),
  });
  app.route(
    "/api/v1/bekesah",
    createBekesahRoutes({
      controller: bekesahController,
      authenticate: di.authenticate,
      softAuth: di.softAuthenticate,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );
  app.route(
    "/api/v1/users",
    createUserBekesahRoutes({
      controller: bekesahController,
      authenticate: di.authenticate,
      softAuth: di.softAuthenticate,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );
  app.route(
    "/api/v1/admin/jinye",
    createAdminJinyeRoutes({
      controller: jinyeController,
      authenticate: di.authenticate,
    }),
  );
  app.route(
    "/api/v1/admin/jinye-reports",
    createAdminJinyeReportRoutes({
      controller: jinyeReportController,
      authenticate: di.authenticate,
    }),
  );

  const contentReportRepo = new ContentReportRepositoryImpl(db);
  const contentReportController = new ContentReportController({
    submit: new SubmitContentReportUseCase(
      contentReportRepo,
      di.auditRepo,
      di.explorationGroupNotifier,
      di.reportGroupCooldown,
    ),
    list: new ListContentReportsUseCase(contentReportRepo),
    resolve: new ResolveContentReportUseCase(contentReportRepo, di.auditRepo),
    imageController,
  });
  app.route(
    "/api/v1/content-reports",
    createContentReportRoutes({
      controller: contentReportController,
      authenticate: di.authenticate,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );
  app.route(
    "/api/v1/admin/content-reports",
    createAdminContentReportRoutes({
      controller: contentReportController,
      authenticate: di.authenticate,
    }),
  );

  const hashtagTrendingRepo = new HashtagTrendingRepositoryImpl(db);
  const hashtagController = new HashtagController({
    listTimeline: new ListHashtagTimelineUseCase(
      new HashtagTimelineRepositoryImpl(db),
    ),
    listTrending: new ListHashtagTrendingUseCase(hashtagTrendingRepo),
  });
  app.route(
    "/api/v1/hashtags",
    createHashtagRoutes({
      controller: hashtagController,
      softAuth: di.softAuthenticate,
    }),
  );

  const hubSearchController = new HubSearchController({
    search: new HubSearchUseCase(
      new HubSearchRepositoryImpl(db),
      new SuggestMentionUsersUseCase(di.publicUserRepo),
      new SearchWordsUseCase(
        di.wordRepo,
        di.searchMissRepo,
        di.commentBlocklistRepo,
        di.activityEvents,
      ),
    ),
  });
  app.route(
    "/api/v1/search",
    createHubSearchRoutes({
      controller: hubSearchController,
      softAuth: di.softAuthenticate,
    }),
  );
}
