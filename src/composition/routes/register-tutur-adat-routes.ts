/** Tutur Adat - encyclopedia-lite (entries, contributions, comments, reports). */
import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppVariables } from '@/shared/types';
import * as di from '../container';
import { db } from '@/shared/database/drizzle/client';
import { TuturAdatRepositoryImpl } from '@/modules/tutur-adat/infrastructure/tutur-adat.repository.impl';
import {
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
} from '@/modules/tutur-adat/application/use-cases/entry.use-cases';
import {
  CreateTuturAdatCommentUseCase,
  DeleteTuturAdatCommentUseCase,
  ListMyTuturAdatContributionsUseCase,
  ListTuturAdatCommentsUseCase,
  ListTuturAdatContributionsUseCase,
  ResubmitTuturAdatContributionUseCase,
  ReviewTuturAdatContributionUseCase,
  SubmitTuturAdatContributionUseCase,
  TakedownTuturAdatCommentUseCase,
  UpdateTuturAdatCommentUseCase,
} from '@/modules/tutur-adat/application/use-cases/tutur-adat-contribution.use-cases';
import { TuturAdatReportUseCases } from '@/modules/tutur-adat/application/use-cases/tutur-adat-report.use-cases';
import { TuturAdatController } from '@/modules/tutur-adat/presentation/v1/tutur-adat.controller';
import {
  createAdminTuturAdatRoutes,
  createTuturAdatRoutes,
} from '@/modules/tutur-adat/presentation/v1/tutur-adat.routes';

export function registerTuturAdatRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
): void {
  const repo = new TuturAdatRepositoryImpl(db);
  const controller = new TuturAdatController({
    repo,
    listEntries: new ListEntriesUseCase(repo),
    getEntry: new GetEntryBySlugUseCase(repo),
    searchEntries: new SearchEntriesUseCase(repo),
    listCategories: new ListTuturAdatCategoriesUseCase(repo),
    createEntry: new CreateEntryUseCase(
      repo,
      di.auditRepo,
      di.activityEvents,
    ),
    updateEntry: new UpdateEntryUseCase(repo, di.auditRepo),
    setStatus: new SetEntryStatusUseCase(
      repo,
      di.auditRepo,
      di.activityEvents,
    ),
    listRevisions: new ListEntryRevisionsUseCase(repo),
    restoreRevision: new RestoreEntryRevisionUseCase(repo, di.auditRepo),
    setClapCount: new SetTuturAdatClapCountUseCase(repo),
    listComments: new ListTuturAdatCommentsUseCase(repo),
    createComment: new CreateTuturAdatCommentUseCase(
      repo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.activityEvents,
      di.indexHashtags,
    ),
    updateComment: new UpdateTuturAdatCommentUseCase(
      repo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.indexHashtags,
    ),
    deleteComment: new DeleteTuturAdatCommentUseCase(repo, di.indexHashtags),
    takedownComment: new TakedownTuturAdatCommentUseCase(
      repo,
      di.auditRepo,
      di.indexHashtags,
    ),
    submitContribution: new SubmitTuturAdatContributionUseCase(
      repo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.explorationGroupNotifier,
    ),
    resubmitContribution: new ResubmitTuturAdatContributionUseCase(
      repo,
      di.auditRepo,
      di.commentBlocklistRepo,
      di.recordAbuseSignal,
      di.explorationGroupNotifier,
    ),
    listMyContributions: new ListMyTuturAdatContributionsUseCase(repo),
    listContributions: new ListTuturAdatContributionsUseCase(repo),
    reviewContribution: new ReviewTuturAdatContributionUseCase(
      repo,
      di.auditRepo,
      di.activityEvents,
    ),
    reports: new TuturAdatReportUseCases(
      db,
      repo,
      di.auditRepo,
      di.explorationGroupNotifier,
      di.reportGroupCooldown,
    ),
  });

  app.route(
    '/api/v1/tutur-adat',
    createTuturAdatRoutes({
      controller,
      authenticate: di.authenticate,
      optionalAuthenticate: di.optionalAuthenticate,
      requireApprovedClient: di.requireContributeWriteClient,
      requireLegalConsent: di.requireLegalConsent,
    }),
  );
  app.route(
    '/api/v1/admin/tutur-adat',
    createAdminTuturAdatRoutes({
      controller,
      authenticate: di.authenticate,
    }),
  );
}
