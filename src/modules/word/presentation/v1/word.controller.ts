import type { Context } from 'hono';
import { logger } from '@/shared/logging/logger';
import { UnauthorizedError, BadRequestError } from '@/shared/errors/app-error';
import type { AppVariables, AuthUser } from '@/shared/types';
import { isVerifierRole } from '../../application/utils/resolve-publication';
import type { CreateWordUseCase } from '../../application/use-cases/create-word.use-case';
import type { UpdateWordUseCase } from '../../application/use-cases/update-word.use-case';
import type { GetWordByIdUseCase } from '../../application/use-cases/get-word-by-id.use-case';
import type { GetWordByLemmaUseCase } from '../../application/use-cases/get-word-by-lemma.use-case';
import type { GetWordOfDayUseCase } from '../../application/use-cases/get-word-of-day.use-case';
import type { SearchWordsUseCase } from '../../application/use-cases/search-words.use-case';
import type { VerifyWordUseCase } from '../../application/use-cases/verify-word.use-case';
import type { VerifyMeaningUseCase } from '../../application/use-cases/verify-meaning.use-case';
import type { PublishWordUseCase } from '../../application/use-cases/publish-word.use-case';
import type { SoftDeleteWordUseCase } from '../../application/use-cases/soft-delete-word.use-case';
import type { BulkWordsActionUseCase } from '../../application/use-cases/bulk-words-action.use-case';
import type { TakedownWordUseCase } from '../../application/use-cases/takedown-word.use-case';
import type { RestoreWordUseCase } from '../../application/use-cases/restore-word.use-case';
import type { AddPronunciationUseCase } from '../../application/use-cases/add-pronunciation.use-case';
import type { AddWordImageUseCase } from '../../application/use-cases/add-word-image.use-case';
import type { AddExampleUseCase } from '../../application/use-cases/add-example.use-case';
import type { UpdateExampleUseCase } from '../../application/use-cases/update-example.use-case';
import type { AddMeaningUseCase } from '../../application/use-cases/add-meaning.use-case';
import type { ImportWordsUseCase } from '../../application/use-cases/import-words.use-case';
import type { BatchContributeWordsUseCase } from '../../application/use-cases/batch-contribute-words.use-case';
import type { RollbackWordImportSessionUseCase } from '../../application/use-cases/rollback-word-import-session.use-case';
import type {
  ClaimWordImportSessionUseCase,
  GetWordImportSessionUseCase,
  ListWordImportSessionsUseCase,
  SaveWordImportSessionUseCase,
} from '../../application/use-cases/word-import-session.use-cases';
import type { UploadPronunciationAudioUseCase } from '../../application/use-cases/upload-pronunciation-audio.use-case';
import type { DeletePronunciationAudioUseCase } from '../../application/use-cases/delete-pronunciation-audio.use-case';
import type { SoftDeleteMeaningUseCase } from '../../application/use-cases/soft-delete-meaning.use-case';
import type {
  CreateWordBody,
  SearchWordsQueryBody,
  AdminListWordsQueryBody,
  ListWordsQueryBody,
  ListLatestWordsQueryBody,
} from './validators/create-word.validator';
import type { ImportWordsBody } from './validators/import-words.validator';
import type { BatchContributeWordsBody } from './validators/batch-contribute-words.validator';
import type {
  ClaimImportSessionBody,
  ListImportSessionsQuery,
  SaveImportSessionBody,
} from './validators/import-session.validator';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import type { BulkWordsBody } from './validators/bulk-words.validator';
import type { UpdateWordBody } from './validators/update-word.validator';
import type { TakedownWordBody } from '@/modules/word-report/presentation/v1/validators/word-report.validator';
import type {
  AddExampleBody,
  AddMeaningBody,
  AddPronunciationBody,
  AddWordImageBody,
  UpdateExampleBody,
} from './validators/word-media.validator';
import { toCreateWordDto, toUpdateWordDto } from './map-create-word';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import {
  clientIpKey,
  normalizedDeviceId,
} from '@/shared/middlewares/rate-limit.middleware';
import type { AnonClientContext } from '@/shared/moderation/record-anon-abuse-signal.use-case';
import type { LatestWordSummary, WordClassSummary, WordDetail } from '../../domain/entities/word.entity';
import { mapPublicWordImageUrl } from './map-word-image-url';
import type { ListAdminWordsUseCase } from '../../application/use-cases/list-admin-words.use-case';
import type { ListWordsUseCase } from '../../application/use-cases/list-words.use-case';
import type { ListLatestWordsUseCase } from '../../application/use-cases/list-latest-words.use-case';
import type { ListDuplicateWordsUseCase } from '../../application/use-cases/list-duplicate-words.use-case';
import {
  pickDefaultKeepWordId,
} from '../../application/use-cases/list-duplicate-words.use-case';
import type { MergeDuplicateWordsUseCase } from '../../application/use-cases/merge-duplicate-words.use-case';
import type { ListCommaSplitsUseCase } from '../../application/use-cases/list-comma-splits.use-case';
import type { ApplyCommaSplitUseCase } from '../../application/use-cases/apply-comma-split.use-case';
import type { MarkCommaLiteralUseCase } from '../../application/use-cases/mark-comma-literal.use-case';
import { MAX_AUDIO_BYTES } from '../../application/utils/validate-audio-file';
import type {
  ApplyCommaSplitBody,
  MarkCommaLiteralBody,
  MergeDuplicateWordsBody,
} from './validators/create-word.validator';

export class WordController {
  constructor(
    private readonly deps: {
      create: CreateWordUseCase;
      update: UpdateWordUseCase;
      getById: GetWordByIdUseCase;
      getByLemma: GetWordByLemmaUseCase;
      wordOfDay: GetWordOfDayUseCase;
      search: SearchWordsUseCase;
      listAdmin: ListAdminWordsUseCase;
      list: ListWordsUseCase;
      listLatest: ListLatestWordsUseCase;
      listDuplicates: ListDuplicateWordsUseCase;
      mergeDuplicates: MergeDuplicateWordsUseCase;
      listCommaSplits: ListCommaSplitsUseCase;
      applyCommaSplit: ApplyCommaSplitUseCase;
      markCommaLiteral: MarkCommaLiteralUseCase;
      verify: VerifyWordUseCase;
      verifyMeaning: VerifyMeaningUseCase;
      publish: PublishWordUseCase;
      deleteWord: SoftDeleteWordUseCase;
      bulkWords: BulkWordsActionUseCase;
      takedownWord: TakedownWordUseCase;
      restoreWord: RestoreWordUseCase;
      addPronunciation: AddPronunciationUseCase;
      addWordImage: AddWordImageUseCase;
      addExample: AddExampleUseCase;
      updateExample: UpdateExampleUseCase;
      addMeaning: AddMeaningUseCase;
      importWords: ImportWordsUseCase;
      batchContributeWords: BatchContributeWordsUseCase;
      saveImportSession: SaveWordImportSessionUseCase;
      listImportSessions: ListWordImportSessionsUseCase;
      getImportSession: GetWordImportSessionUseCase;
      claimImportSession: ClaimWordImportSessionUseCase;
      rollbackImportSession: RollbackWordImportSessionUseCase;
      uploadPronunciationAudio: UploadPronunciationAudioUseCase;
      deletePronunciationAudio: DeletePronunciationAudioUseCase;
      softDeleteMeaning: SoftDeleteMeaningUseCase;
      listWordClasses: () => Promise<WordClassSummary[]>;
      /** provider gambar aktif - dari composition root, bukan hardcode */
      imageProviderName: string;
      /** Soft-mute IP/device untuk kontribusi tanpa login. */
      assertAnonWriteAllowed?: (ctx: AnonClientContext) => Promise<void>;
      /** Kartu content_links untuk lemma (artikel/eksplorasi terkait). */
      listRelated?: {
        execute(
          kind: 'word',
          id: string,
          preloadedEdges?: Array<{
            aKind: string;
            aId: string;
            bKind: string;
            bId: string;
          }>,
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
      replaceRelated?: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        execute(input: any): Promise<unknown>;
      };
    },
  ) {}

  async create(c: Context, body: CreateWordBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    const { word, warnings, inlineCreatedWords, inlineWarnings, searchMissId } = await this.deps.create.execute(
      toCreateWordDto(body, this.deps.imageProviderName),
      { userId: actor.user_id, role: actor.role, roles: actor.roles, requestId },
    );

    if (body.related !== undefined && this.deps.replaceRelated) {
      await this.deps.replaceRelated.execute({
        anchor: { kind: 'word', id: word.id },
        related: body.related,
        createdBy: actor.user_id,
      });
    }

    // Event bisnis + request_id menyambung log & jejak audit (Section 14)
    logger.info(
      {
        request_id: requestId,
        word_id: word.id,
        lemma: word.lemma,
        status: word.status,
        inline_created_count: inlineCreatedWords.length,
      },
      'word created',
    );

    return c.json(
      {
        success: true as const,
        data: {
          word_id: word.id,
          lemma: word.lemma,
          word_type: word.wordType,
          status: word.status,
          is_verified: word.isVerified,
          created_at: word.createdAt.toISOString(),
          search_miss_id: searchMissId,
          ...(warnings.length > 0 ? { warnings } : {}),
          ...(inlineCreatedWords.length > 0
            ? {
                inline_created_words: inlineCreatedWords.map((inline, i) => ({
                  word_id: inline.id,
                  lemma: inline.lemma,
                  relation_type: inline.relationType,
                  word_type: inline.wordType,
                  status: inline.status,
                  is_verified: inline.isVerified,
                  meanings_count: inline.meaningsCount,
                  inherited_meanings_count: inline.inheritedMeaningsCount,
                  overridden_meanings_count: inline.overriddenMeaningsCount,
                  ...(inlineWarnings[i].length > 0 ? { warnings: inlineWarnings[i] } : {}),
                })),
              }
            : {}),
        },
      },
      201,
    );
  }

  async importWords(c: Context, body: ImportWordsBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    const result = await this.deps.importWords.execute(body, {
      userId: actor.user_id,
      role: actor.role,
      roles: actor.roles,
      requestId,
    });
    return c.json({ success: true as const, data: result }, body.mode === 'commit' ? 201 : 200);
  }

  async batchContributeWords(c: Context, body: BatchContributeWordsBody) {
    const ctx = c as Context<{ Variables: AppVariables }>;
    const authUser = ctx.get('user');
    const triggeredBy = authUser?.user_id ?? ANONIM_USER_ID;
    const clientIp = clientIpKey(c);
    const deviceId = normalizedDeviceId(c);
    if (!authUser) {
      await this.deps.assertAnonWriteAllowed?.({ clientIp, deviceId });
    }
    const result = await this.deps.batchContributeWords.execute({
      rows: body.rows,
      contributorName: body.contributor_name,
      triggeredBy,
      clientIp,
      deviceId,
    });
    return c.json({ success: true as const, data: result }, 201);
  }

  async saveImportSession(c: Context, body: SaveImportSessionBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const session = await this.deps.saveImportSession.execute({
      id: body.id,
      triggeredBy: actor.user_id,
      attributedTo: body.attributed_to,
      sourceLabel: body.source_label,
      supportName: body.support_name,
      supportType: body.support_type,
      supportAddress: body.support_address,
      supportTitle: body.support_title,
      supportDesc: body.support_desc,
      status: body.status,
      total: body.total,
      createdCount: body.created_count,
      duplicatesCount: body.duplicates_count,
      meaningsAddedCount: body.meanings_added_count,
      invalidCount: body.invalid_count,
      items: body.items,
    });
    return c.json({ success: true as const, data: this.toImportSessionData(session) }, 201);
  }

  async listImportSessions(c: Context, query: ListImportSessionsQuery) {
    const limit = query.limit ?? 20;
    const page = await this.deps.listImportSessions.execute({
      limit,
      cursor: query.cursor,
      q: query.q,
    });
    return c.json({
      success: true as const,
      data: page.items.map((session) => this.toImportSessionData(session)),
      meta: {
        limit,
        next_cursor: page.nextCursor,
        has_more: page.hasMore,
      },
    });
  }

  async getImportSession(c: Context, id: string) {
    const session = await this.deps.getImportSession.execute(id);
    return c.json({ success: true as const, data: this.toImportSessionData(session) });
  }

  async claimImportSession(c: Context, id: string, body: ClaimImportSessionBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const session = await this.deps.claimImportSession.execute({
      sessionId: id,
      attributedTo: body.attributed_to,
      claimedBy: actor.user_id,
    });
    return c.json({ success: true as const, data: this.toImportSessionData(session) });
  }

  async rollbackImportSession(c: Context, id: string) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    const result = await this.deps.rollbackImportSession.execute({
      sessionId: id,
      actorId: actor.user_id,
      requestId,
    });
    return c.json({
      success: true as const,
      data: {
        session_id: result.session_id,
        deleted_count: result.deleted_count,
        session: this.toImportSessionData(result.session),
      },
    });
  }

  private toImportSessionData(session: {
    id: string;
    triggeredBy: string;
    triggeredByUsername: string | null;
    triggeredByDisplayName: string | null;
    attributedTo: string;
    attributedToUsername: string | null;
    attributedToDisplayName: string | null;
    sourceLabel: string | null;
    supportName: string | null;
    supportType: 'web' | 'book' | 'article' | 'other' | null;
    supportAddress: string | null;
    supportTitle: string | null;
    supportDesc: string | null;
    claimedBy: string | null;
    claimedByUsername: string | null;
    claimedByDisplayName: string | null;
    claimedAt: Date | null;
    status: 'running' | 'completed' | 'cancelled' | 'failed';
    total: number;
    createdCount: number;
    duplicatesCount: number;
    meaningsAddedCount: number;
    invalidCount: number;
    items: {
      lemma: string;
      outcome: 'created' | 'meanings_added' | 'skipped' | 'invalid';
      meanings_added: number;
      message?: string;
      word_id?: string;
    }[];
    createdAt: Date;
    finishedAt: Date | null;
    rolledBackAt: Date | null;
    rolledBackBy: string | null;
  }) {
    return {
      id: session.id,
      triggered_by: session.triggeredBy,
      triggered_by_username: session.triggeredByUsername,
      triggered_by_display_name: session.triggeredByDisplayName,
      attributed_to: session.attributedTo,
      attributed_to_username: session.attributedToUsername,
      attributed_to_display_name: session.attributedToDisplayName,
      source_label: session.sourceLabel,
      support_name: session.supportName,
      support_type: session.supportType,
      support_address: session.supportAddress,
      support_title: session.supportTitle,
      support_desc: session.supportDesc,
      claimed_by: session.claimedBy,
      claimed_by_username: session.claimedByUsername,
      claimed_by_display_name: session.claimedByDisplayName,
      claimed_at: session.claimedAt?.toISOString() ?? null,
      can_claim: session.attributedTo === CSV_IMPORTER_USER_ID,
      status: session.status,
      total: session.total,
      created_count: session.createdCount,
      duplicates_count: session.duplicatesCount,
      meanings_added_count: session.meaningsAddedCount,
      invalid_count: session.invalidCount,
      items: session.items,
      created_at: session.createdAt.toISOString(),
      finished_at: session.finishedAt?.toISOString() ?? null,
      rolled_back_at: session.rolledBackAt?.toISOString() ?? null,
      rolled_back_by: session.rolledBackBy,
    };
  }

  async detail(c: Context, id: string) {
    const viewerRoles = (c.get('user') as AuthUser | undefined)?.roles;
    const focusMeaningId = parseFocusMeaningId(c);
    const includeUnverified = parseIncludeUnverified(c);
    const word = await this.deps.getById.execute(id, {
      viewerRoles,
      focusMeaningId,
      includeUnverified,
    });
    const viewerIsVerifier = Boolean(viewerRoles && isVerifierRole(viewerRoles));
    setPublicWordReadCache(c, {
      privateCache: Boolean(focusMeaningId || includeUnverified || viewerIsVerifier),
    });
    const related = this.deps.listRelated
      ? await this.deps.listRelated.execute(
          'word',
          word.id,
          word.relatedContentEdges ?? [],
        )
      : [];
    return c.json({
      success: true as const,
      data: {
        ...this.toDetailData(word, { redactStagingImages: true }),
        related: related.map((r) => ({
          kind: r.kind,
          id: r.id,
          slug: r.slug,
          title: r.title,
          cover_url: r.coverUrl,
        })),
      },
    });
  }

  /** URL publik /words/<lemma> - resolusi homonim di repository. */
  async detailByLemma(c: Context, lemma: string) {
    const viewerRoles = (c.get('user') as AuthUser | undefined)?.roles;
    const focusMeaningId = parseFocusMeaningId(c);
    const includeUnverified = parseIncludeUnverified(c);
    const word = await this.deps.getByLemma.execute(lemma, {
      viewerRoles,
      focusMeaningId,
      includeUnverified,
    });
    const viewerIsVerifier = Boolean(viewerRoles && isVerifierRole(viewerRoles));
    setPublicWordReadCache(c, {
      privateCache: Boolean(focusMeaningId || includeUnverified || viewerIsVerifier),
    });
    // api#142 #6: edges dari children batch; kosong = 0 execute tambahan.
    const related = this.deps.listRelated
      ? await this.deps.listRelated.execute(
          'word',
          word.id,
          word.relatedContentEdges ?? [],
        )
      : [];
    return c.json({
      success: true as const,
      data: {
        ...this.toDetailData(word, { redactStagingImages: true }),
        related: related.map((r) => ({
          kind: r.kind,
          id: r.id,
          slug: r.slug,
          title: r.title,
          cover_url: r.coverUrl,
        })),
      },
    });
  }

  /** 28-api-word-of-the-day.md - payload detail + date + is_new_this_week,
   *  atau data:null saat korpus published kosong (state normal).
   *  Cache 5 menit / CDN 1 jam: hasil deterministik per tanggal WIB. */
  async wordOfDay(c: Context) {
    const { date, isNewThisWeek, word } = await this.deps.wordOfDay.execute();
    c.header('Cache-Control', 'public, max-age=300, s-maxage=3600');
    return c.json({
      success: true as const,
      data: word
        ? {
            ...this.toDetailData(word, { redactStagingImages: true }),
            date,
            is_new_this_week: isNewThisWeek,
          }
        : null,
    });
  }

  /**
   * Detail kata SEMUA status - prefill form edit admin (05-api-edit-kata.md).
   * Endpoint publik detail tetap published-only; ini satu-satunya jalan
   * membuka draft/pending_review/rejected untuk diedit.
   */
  async adminDetail(c: Context, id: string) {
    const word = await this.deps.getById.execute(id, { includeAllStatuses: true });
    return c.json({
      success: true as const,
      data: {
        ...this.toDetailData(word, { redactStagingImages: false }),
        created_at: word.createdAt.toISOString(),
        updated_at: word.updatedAt ? word.updatedAt.toISOString() : null,
        takedown_reason_code: word.takedownReasonCode,
        takedown_note: word.takedownNote,
        taken_down_at: word.takenDownAt ? word.takenDownAt.toISOString() : null,
      },
    });
  }

  /** Edit kata - PUT full replace (05-api-edit-kata.md) */
  async update(c: Context, id: string, body: UpdateWordBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    const { word, warnings } = await this.deps.update.execute(
      id,
      toUpdateWordDto(body, this.deps.imageProviderName),
      { userId: actor.user_id, role: actor.role, roles: actor.roles, requestId },
    );

    if (body.related !== undefined && this.deps.replaceRelated) {
      await this.deps.replaceRelated.execute({
        anchor: { kind: 'word', id: word.id },
        related: body.related,
        createdBy: actor.user_id,
      });
    }

    logger.info(
      { request_id: requestId, word_id: word.id, lemma: word.lemma, status: word.status },
      'word updated',
    );

    return c.json({
      success: true as const,
      data: {
        word_id: word.id,
        lemma: word.lemma,
        word_type: word.wordType,
        status: word.status,
        is_verified: word.isVerified,
        is_corrected: word.isCorrected,
        updated_at: word.updatedAt ? word.updatedAt.toISOString() : null,
        ...(warnings.length > 0 ? { warnings } : {}),
      },
    });
  }

  // Mapping WordDetail → response - dipakai bersama detail publik & admin.
  // redactStagingImages: GET publik menyembunyikan URL ImageKit belum diverifikasi.
  private toDetailData(word: WordDetail, opts: { redactStagingImages: boolean }) {
    return {
      id: word.id,
      lemma: word.lemma,
      lemma_allows_comma: word.lemmaAllowsComma,
      language_id: word.languageId,
      notes: word.notes,
      word_type: word.wordType,
      usage_labels: word.usageLabels,
      status: word.status,
      is_verified: word.isVerified,
      is_corrected: word.isCorrected,
      self_verified: Boolean(
        word.isVerified && word.createdBy && word.verifiedBy && word.createdBy === word.verifiedBy,
      ),
      created_by: word.creator
        ? {
            username: word.creator.username,
            display_name: word.creator.displayName,
            role: word.creator.role,
          }
        : null,
      verified_by:
        word.isVerified && word.verifier
          ? {
              username: word.verifier.username,
              display_name: word.verifier.displayName,
              role: word.verifier.role,
            }
          : null,
      verified_at: word.isVerified && word.verifiedAt ? word.verifiedAt.toISOString() : null,
      meanings: word.meanings.map((m) => ({
        id: m.id,
        word_class: m.wordClass
          ? {
              id: m.wordClass.id,
              code: m.wordClass.code,
              name: m.wordClass.name,
              alias: m.wordClass.alias,
              description: m.wordClass.description,
              parent_id: m.wordClass.parentId,
            }
          : null,
        inherited_from_meaning_id: m.inheritedFromMeaningId,
        definition: m.definition,
        // 17: false = placeholder "-" - client menurunkan CTA "Bantu definisi"
        is_have_definition: m.isHaveDefinition,
        is_have_translation: m.isHaveTranslation,
        meaning_source: m.meaningSource,
        order_index: m.orderIndex,
        is_verified: m.isVerified,
        needs_review: m.needsReview,
        verified_at: m.isVerified && m.verifiedAt ? m.verifiedAt.toISOString() : null,
        verified_by:
          m.isVerified && m.verifier
            ? {
                username: m.verifier.username,
                display_name: m.verifier.displayName,
                role: m.verifier.role,
              }
            : null,
        created_by: m.creator
          ? {
              username: m.creator.username,
              display_name: m.creator.displayName,
              avatar_url: m.creator.avatarUrl,
              role: m.creator.role,
            }
          : null,
        translations: m.translations.map((t) => ({
          language_id: t.languageId,
          translation_text: t.translationText,
          translation_type: t.translationType,
          translation_allows_comma: t.translationAllowsComma ?? false,
        })),
        examples: m.examples.map((e) => ({
          id: e.id,
          source_language_id: e.sourceLanguageId,
          source_sentence: e.sourceSentence,
          target_language_id: e.targetLanguageId,
          target_sentence: e.targetSentence,
          source_type: e.sourceType,
          is_verified: e.isVerified ?? false,
          audios: (e.audios ?? []).map((a) => ({
            id: a.id,
            url: a.url,
            dialect_id: a.dialectId,
            speaker_name: a.speakerName,
            duration_ms: a.durationMs,
            is_primary: a.isPrimary,
            mime_type: a.mimeType,
            is_verified: a.isVerified ?? false,
          })),
        })),
      })),
      categories: word.categories,
      pronunciations: word.pronunciations.map((p) => ({
        id: p.id,
        notation: p.notation,
        value: p.value,
        dialect_id: p.dialectId,
        is_verified: p.isVerified ?? false,
      })),
      images: word.images.map((img) => {
        const mapped = mapPublicWordImageUrl(
          {
            url: img.url,
            provider: img.provider,
            isVerified: img.isVerified,
            providerFileId: img.providerFileId,
            sourceType: img.sourceType,
          },
          { redactStaging: opts.redactStagingImages },
        );
        return {
          id: img.id,
          url: mapped.url,
          // WAJIB untuk round-trip PUT edit (full-replace): tanpa ini form
          // edit tidak bisa mengirim ulang images[] → gambar terhapus senyap
          provider_file_id: mapped.providerFileId,
          sha:
            opts.redactStagingImages &&
            (img.provider === 'imagekit' || img.sourceType === 'jinye') &&
            img.isVerified !== true
              ? null
              : img.sha,
          alt_text: img.altText,
          is_primary: img.isPrimary,
          // Foto lemma hasil promote Jinye: tautan balik ke Jinye sumber
          source_jinye_id:
            img.sourceType === 'jinye' && img.sourceReference
              ? img.sourceReference.split(':')[0]
              : null,
          content_warnings: img.contentWarnings ?? [],
          // Publik juga butuh is_verified agar klien blur/pending tanpa tebak placehold.co
          is_verified: img.isVerified ?? false,
          // Hanya baris stock yang punya atribusi, jadi provider di sini aman
          // untuk publik (staging imagekit tidak pernah ikut terekspos).
          attribution: img.attribution ? { ...img.attribution, provider: img.provider } : null,
          ...(opts.redactStagingImages
            ? {}
            : {
                provider: img.provider,
              }),
        };
      }),
      audios: word.audios.map((a) => ({
        id: a.id,
        url: a.url,
        dialect_id: a.dialectId,
        speaker_name: a.speakerName,
        duration_ms: a.durationMs,
        is_primary: a.isPrimary,
        mime_type: a.mimeType,
        is_verified: a.isVerified ?? false,
      })),
      related_words: word.relatedWords.map((rel) => ({
        word_id: rel.wordId,
        lemma: rel.lemma,
        relation_type: rel.relationType,
      })),
    appears_in: word.appearsIn.map((rel) => ({
      word_id: rel.wordId,
      lemma: rel.lemma,
      relation_type: rel.relationType,
    })),
    appears_in_karya: (word.appearsInKarya ?? []).map((row) => ({
      karya_slug: row.karyaSlug,
      karya_title: row.karyaTitle,
      excerpt_id: row.excerptId,
      excerpt_kind: row.excerptKind,
      start: row.start,
      end: row.end,
      snippet: row.snippet,
    })),
    // PRD relasi-lemma: kelompok makna published (label UX "Makna terkait")
    meaning_groups: (word.meaningGroups ?? []).map((g) => ({
      group_id: g.groupId,
      name: g.name,
      description: g.description,
      members: g.members.map((m) => ({
        word_id: m.wordId,
        lemma: m.lemma,
        notes: m.notes,
      })),
    })),
      variants: word.variants.map((v) => ({
        id: v.id,
        form: v.form,
        variant_type: v.variantType,
        affix_type: v.affixType,
        affix_value: v.affixValue,
        dialect_id: v.dialectId,
        notes: v.notes,
      })),
      ...(word.importSource
        ? {
            import_source: {
              support_name: word.importSource.supportName,
              support_type: word.importSource.supportType,
              support_address: word.importSource.supportAddress,
              support_title: word.importSource.supportTitle,
              support_desc: word.importSource.supportDesc,
            },
          }
        : {}),
    };
  }

  async search(c: Context, query: SearchWordsQueryBody) {
    // Soft auth (sudah dipasang di route): tanpa token tetap tamu, tidak 401.
    // Id untuk search miss; roles untuk gate verifikator (pending + published).
    const user = c.get('user') as AuthUser | undefined;
    const { items, meta } = await this.deps.search.execute({
      q: query.q,
      limit: query.limit,
      cursor: query.cursor,
      qMatch: query.q_match,
      searchIn: query.search_in,
      translationLanguageId: query.translation_language_id,
      wordType: query.word_type,
      isVerified: query.is_verified,
      category: query.category,
      categories: query.categories,
      // Publik: hanya `true` yang menyaring (false/omit = tanpa filter media).
      hasAudio: query.has_audio === true ? true : undefined,
      hasImage: query.has_image === true ? true : undefined,
      hasExample: query.has_example === true ? true : undefined,
      hasPronunciation: query.has_pronunciation === true ? true : undefined,
      // Omit = true (commit). Typeahead kirim record_miss=false.
      recordMiss: query.record_miss,
      viewerId: user?.user_id,
      viewerRoles: user?.roles,
    });
    // Jangan cache: search miss/counter = side-effect tulis per request.
    c.header('Cache-Control', 'private, no-store');
    return c.json({
      success: true as const,
      data: items.map(toListItem),
      meta,
    });
  }

  /** Panel admin Kata - filter tayang via tabs (published true|false|all) */
  async listAdmin(c: Context, query: AdminListWordsQueryBody) {
    const { items, meta } = await this.deps.listAdmin.execute({
      q: query.q,
      limit: query.limit,
      cursor: query.cursor,
      wordType: query.word_type,
      isVerified: query.is_verified,
      published: query.published,
      hasImage: query.has_image,
      needsReview: query.needs_review,
    });
    return c.json({
      success: true as const,
      data: items.map(toListItem),
      meta,
    });
  }

  /** 18-api-list-words.md - browsing A-Z publik (tanpa search-miss) */
  async list(c: Context, query: ListWordsQueryBody) {
    const viewerRoles = (c.get('user') as AuthUser | undefined)?.roles;
    const { items, meta } = await this.deps.list.execute({
      q: query.q,
      letter: query.letter,
      limit: query.limit,
      cursor: query.cursor,
      wordType: query.word_type,
      isVerified: query.is_verified,
      referenceEligible: query.reference_eligible,
      category: query.category,
      categories: query.categories,
      hasAudio: query.has_audio === true ? true : undefined,
      hasImage: query.has_image === true ? true : undefined,
      hasExample: query.has_example === true ? true : undefined,
      hasPronunciation: query.has_pronunciation === true ? true : undefined,
      viewerRoles,
    });
    setPublicWordReadCache(c);
    return c.json({
      success: true as const,
      data: items.map(toListItem),
      meta,
    });
  }

  /** Feed beranda - published, urut waktu persetujuan. */
  async listLatest(c: Context, query: ListLatestWordsQueryBody) {
    const { items, meta } = await this.deps.listLatest.execute({
      limit: query.limit,
      cursor: query.cursor,
    });
    return c.json({
      success: true as const,
      data: items.map(toLatestItem),
      meta,
    });
  }

  async verify(c: Context, id: string, verified: boolean) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    await this.deps.verify.execute({
      wordId: id,
      verified,
      actorId: actor.user_id,
      requestId,
    });
    return c.json({ success: true as const, data: null });
  }

  async verifyMeaning(c: Context, meaningId: string, verified: boolean) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    const result = await this.deps.verifyMeaning.execute({
      meaningId,
      verified,
      actorId: actor.user_id,
      requestId,
    });
    return c.json({
      success: true as const,
      data: { meaning_id: meaningId, word_id: result.wordId, is_verified: verified },
    });
  }

  async publish(c: Context, id: string, published: boolean) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    const result = await this.deps.publish.execute({
      wordId: id,
      published,
      actorId: actor.user_id,
      requestId,
    });
    return c.json({
      success: true as const,
      data: {
        word_id: result.wordId,
        merged_into_word_id: result.mergedIntoWordId,
      },
    });
  }

  async listDuplicates(c: Context) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');

    const { groups, totalGroups } = await this.deps.listDuplicates.execute();
    return c.json({
      success: true as const,
      data: {
        total_groups: totalGroups,
        groups: groups.map((g) => {
          const defaultKeep = pickDefaultKeepWordId(g.items);
          return {
            lemma: g.lemma,
            language_id: g.languageId,
            language_code: g.languageCode,
            default_keep_word_id: defaultKeep,
            items: g.items.map((item) => ({
              id: item.id,
              lemma: item.lemma,
              language_id: item.languageId,
              language_code: item.languageCode,
              word_type: item.wordType,
              status: item.status,
              is_verified: item.isVerified,
              meanings_count: item.meaningsCount,
              created_at: item.createdAt.toISOString(),
              suggested_keep: item.id === defaultKeep,
            })),
          };
        }),
      },
    });
  }

  async mergeDuplicates(c: Context, body: MergeDuplicateWordsBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    const result = await this.deps.mergeDuplicates.execute({
      keepWordId: body.keep_word_id,
      mergeWordIds: body.merge_word_ids,
      actorId: actor.user_id,
      requestId,
    });
    return c.json({
      success: true as const,
      data: {
        keep_word_id: result.keepWordId,
        merged_word_ids: result.mergedWordIds,
      },
    });
  }

  async listCommaSplits(c: Context) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');

    const result = await this.deps.listCommaSplits.execute();
    return c.json({
      success: true as const,
      data: {
        total: result.total,
        lemmas: result.lemmas.map((item) => ({
          word_id: item.wordId,
          lemma: item.lemma,
          language_id: item.languageId,
          language_code: item.languageCode,
          word_type: item.wordType,
          status: item.status,
          is_verified: item.isVerified,
          meanings_count: item.meaningsCount,
          suggested_parts: item.suggestedParts,
          meaning_preview: item.meaningPreview,
          copied_translation: item.copiedTranslation,
          copied_definition: item.copiedDefinition,
        })),
        translations: result.translations.map((item) => ({
          meaning_translation_id: item.meaningTranslationId,
          meaning_id: item.meaningId,
          word_id: item.wordId,
          lemma: item.lemma,
          translation_text: item.translationText,
          language_id: item.languageId,
          language_code: item.languageCode,
          suggested_parts: item.suggestedParts,
          definition: item.definition,
          word_class_id: item.wordClassId,
        })),
      },
    });
  }

  async applyCommaSplit(c: Context, body: ApplyCommaSplitBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    const result =
      body.kind === 'lemma'
        ? await this.deps.applyCommaSplit.execute({
            kind: 'lemma',
            wordId: body.word_id,
            parts: body.parts,
            meaningOverrides: body.meaning_overrides?.map((item) =>
              item.mode === 'copy'
                ? { mode: 'copy' as const }
                : {
                    mode: 'replace' as const,
                    translationText: item.translation_text,
                    definition: item.definition?.trim() ? item.definition.trim() : null,
                    wordClassId: item.word_class_id ?? null,
                    meaningSource: item.meaning_source,
                  },
            ),
            actorId: actor.user_id,
            requestId,
          })
        : await this.deps.applyCommaSplit.execute({
            kind: 'translation',
            meaningTranslationId: body.meaning_translation_id,
            parts: body.parts,
            actorId: actor.user_id,
            requestId,
          });

    return c.json({
      success: true as const,
      data: {
        kind: result.kind,
        word_id: result.wordId,
        ...(result.createdWordIds ? { created_word_ids: result.createdWordIds } : {}),
        ...(result.meaningIds ? { meaning_ids: result.meaningIds } : {}),
      },
    });
  }

  async markCommaLiteral(c: Context, body: MarkCommaLiteralBody) {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');

    const result =
      body.kind === 'lemma'
        ? await this.deps.markCommaLiteral.execute({
            kind: 'lemma',
            wordId: body.word_id,
            actorId: actor.user_id,
            requestId,
          })
        : await this.deps.markCommaLiteral.execute({
            kind: 'translation',
            meaningTranslationId: body.meaning_translation_id,
            actorId: actor.user_id,
            requestId,
          });

    return c.json({
      success: true as const,
      data: {
        kind: result.kind,
        id: result.id,
      },
    });
  }

  /**
   * Submit kata via endpoint publik /api/v1/contributions/words.
   * - Tanpa Bearer → user sistem Anonim (legacy anonim).
   * - Dengan Bearer valid (optionalAuth) → atribusi ke user login
   *   (role dari JWT). Status tetap dipaksa 'published' (= kirim review);
   *   contributor/role non-verifier → pending_review via resolvePublication.
   * - contributor_name opsional (tamu) → contributions.guest_display_name.
   */
  async createAnon(
    c: Context,
    body: Omit<CreateWordBody, 'status'> & { contributor_name?: string },
  ) {
    const ctx = c as Context<{ Variables: AppVariables }>;
    const requestId = ctx.get('requestId');
    const authUser = ctx.get('user');
    const clientIp = clientIpKey(c);
    const deviceId = normalizedDeviceId(c);
    const actor = authUser
      ? { userId: authUser.user_id, role: authUser.role, roles: authUser.roles, requestId }
      : {
          userId: ANONIM_USER_ID,
          role: 'contributor' as const,
          roles: ['contributor'],
          requestId,
          clientIp,
          deviceId,
        };

    if (!authUser) {
      await this.deps.assertAnonWriteAllowed?.({ clientIp, deviceId });
    }

    const { contributor_name: contributorName, ...wordFields } = body;
    // Nama teks bebas hanya untuk tamu; user login pakai display_name akun.
    const guestName = !authUser ? contributorName?.trim() || null : null;
    const dto = toCreateWordDto(
      { ...wordFields, status: 'published' },
      this.deps.imageProviderName,
    );
    if (guestName) {
      dto.guestDisplayName = guestName;
    }

    const { word, warnings, inlineCreatedWords, inlineWarnings, searchMissId } =
      await this.deps.create.execute(dto, actor);

    return c.json(
      {
        success: true as const,
        data: {
          word_id: word.id,
          lemma: word.lemma,
          word_type: word.wordType,
          status: word.status,
          is_verified: word.isVerified,
          created_at: word.createdAt.toISOString(),
          search_miss_id: searchMissId,
          ...(warnings.length > 0 ? { warnings } : {}),
          ...(inlineCreatedWords.length > 0
            ? {
                inline_created_words: inlineCreatedWords.map((inline, i) => ({
                  word_id: inline.id,
                  lemma: inline.lemma,
                  relation_type: inline.relationType,
                  word_type: inline.wordType,
                  status: inline.status,
                  is_verified: inline.isVerified,
                  meanings_count: inline.meaningsCount,
                  inherited_meanings_count: inline.inheritedMeaningsCount,
                  overridden_meanings_count: inline.overriddenMeaningsCount,
                  ...(inlineWarnings[i].length > 0 ? { warnings: inlineWarnings[i] } : {}),
                })),
              }
            : {}),
        },
      },
      201,
    );
  }

  async addPronunciation(c: Context, wordId: string, body: AddPronunciationBody) {
    const media = await this.withActor(c, (actor) =>
      this.deps.addPronunciation.execute(
        wordId,
        {
          dialectId: body.dialect_id,
          notation: body.notation,
          value: body.value,
          audioUrl: body.audio_url,
          speakerName: body.speaker_name,
          notes: body.notes,
        },
        actor,
      ),
    );
    return c.json(
      {
        success: true as const,
        data: {
          id: media.id,
          word_id: media.wordId,
          dialect_id: media.dialectId,
          notation: media.notation,
          value: media.value,
          audio_url: media.audioUrl,
          speaker_name: media.speakerName,
          notes: media.notes,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        },
      },
      201,
    );
  }

  async addWordImage(c: Context, wordId: string, body: AddWordImageBody) {
    const media = await this.withActor(c, (actor) =>
      this.deps.addWordImage.execute(
        wordId,
        {
          url: body.url,
          provider: body.provider,
          providerFileId: body.provider_file_id,
          sha: body.sha ?? null,
          altText: body.alt_text,
          isPrimary: body.is_primary,
          contentWarnings: body.content_warnings ?? [],
          attribution: body.attribution,
        },
        actor,
      ),
    );
    return c.json(
      {
        success: true as const,
        data: {
          id: media.id,
          word_id: media.wordId,
          url: media.url,
          provider_file_id: media.providerFileId,
          alt_text: media.altText,
          is_primary: media.isPrimary,
          content_warnings: media.contentWarnings,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        },
      },
      201,
    );
  }

  async uploadPronunciationAudio(c: Context, wordId: string) {
    const contentLength = Number(c.req.header('content-length') ?? 0);
    // bodyLimit middleware menangani hard cap; cek cepat sebelum parse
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

    const media = await this.withActor(c, (actor) =>
      this.deps.uploadPronunciationAudio.execute(
        wordId,
        {
          bytes,
          mimeType: file.type || null,
          filename: file.name || null,
          dialectId: strField(body['dialect_id']),
          exampleId: strField(body['example_id']),
          speakerName: strField(body['speaker_name']),
          speakerConsent: body['speaker_consent']?.toString() === 'true',
          durationMs: body['duration_ms'],
        },
        actor,
      ),
    );

    return c.json(
      {
        success: true as const,
        data: {
          id: media.id,
          word_id: media.wordId,
          example_id: media.exampleId,
          dialect_id: media.dialectId,
          url: media.url,
          mime_type: media.mimeType,
          file_size: media.fileSize,
          duration_ms: media.durationMs,
          speaker_name: media.speakerName,
          speaker_consent: media.speakerConsent,
          is_primary: media.isPrimary,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        },
      },
      201,
    );
  }

  async deletePronunciationAudio(c: Context, wordId: string, audioId: string) {
    await this.withActor(c, (actor) =>
      this.deps.deletePronunciationAudio.execute(wordId, audioId, actor),
    );
    return c.body(null, 204);
  }

  async softDeleteMeaning(c: Context, wordId: string, meaningId: string) {
    await this.withActor(c, (actor) =>
      this.deps.softDeleteMeaning.execute(wordId, meaningId, actor),
    );
    return c.body(null, 204);
  }

  async addExample(c: Context, meaningId: string, body: AddExampleBody) {
    const media = await this.withActor(c, (actor) =>
      this.deps.addExample.execute(
        meaningId,
        {
          sourceLanguageId: body.source_language_id,
          sourceSentence: body.source_sentence,
          targetLanguageId: body.target_language_id,
          targetSentence: body.target_sentence,
          sourceType: body.source_type,
          notes: body.notes,
        },
        actor,
      ),
    );
    return c.json(
      {
        success: true as const,
        data: {
          id: media.id,
          meaning_id: media.meaningId,
          source_language_id: media.sourceLanguageId,
          source_sentence: media.sourceSentence,
          target_language_id: media.targetLanguageId,
          target_sentence: media.targetSentence,
          source_type: media.sourceType,
          notes: media.notes,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        },
      },
      201,
    );
  }

  /** GET /api/v1/examples/:exampleId - #244 prefill edit contoh milik sendiri */
  async getMyExample(c: Context, exampleId: string) {
    const media = await this.withActor(c, (actor) => this.deps.updateExample.getMine(exampleId, actor));
    return c.json(
      {
        success: true as const,
        data: {
          id: media.id,
          meaning_id: media.meaningId,
          source_language_id: media.sourceLanguageId,
          source_sentence: media.sourceSentence,
          target_language_id: media.targetLanguageId,
          target_sentence: media.targetSentence,
          source_type: media.sourceType,
          notes: media.notes,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        },
      },
      200,
    );
  }

  /** GET /api/v1/words/:wordId/my-pending-examples - #244 daftar contoh pending milik user untuk kata ini */
  async getMyPendingExamplesForWord(c: Context, wordId: string) {
    const list = await this.withActor(c, (actor) =>
      this.deps.updateExample.listMineForWord(wordId, actor),
    );
    return c.json(
      {
        success: true as const,
        data: list.map((media) => ({
          id: media.id,
          meaning_id: media.meaningId,
          source_language_id: media.sourceLanguageId,
          source_sentence: media.sourceSentence,
          target_language_id: media.targetLanguageId,
          target_sentence: media.targetSentence,
          source_type: media.sourceType,
          notes: media.notes,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        })),
      },
      200,
    );
  }

  /** PATCH /api/v1/examples/:exampleId - #244 edit contoh pending milik sendiri */
  async updateExample(c: Context, exampleId: string, body: UpdateExampleBody) {
    const result = await this.withActor(c, (actor) =>
      this.deps.updateExample.execute(
        exampleId,
        {
          sourceSentence: body.source_sentence,
          targetSentence: body.target_sentence ?? undefined,
          sourceType: body.source_type,
          notes: body.notes,
        },
        actor,
      ),
    );
    if (result.outcome === 'no_changes') {
      return c.json({ success: true as const, data: { id: exampleId, no_changes: true } });
    }
    const media = result.media;
    return c.json(
      {
        success: true as const,
        data: {
          id: media.id,
          meaning_id: media.meaningId,
          source_language_id: media.sourceLanguageId,
          source_sentence: media.sourceSentence,
          target_language_id: media.targetLanguageId,
          target_sentence: media.targetSentence,
          source_type: media.sourceType,
          notes: media.notes,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        },
      },
      200,
    );
  }
  /** POST /api/v1/words/:wordId/meanings - kontribusi definisi (17-api) */
  async addMeaning(c: Context, wordId: string, body: AddMeaningBody) {
    const media = await this.withActor(c, (actor) =>
      this.deps.addMeaning.execute(
        wordId,
        {
          wordClassId: body.word_class_id,
          definition: body.definition,
          translations: body.translations.map((t) => ({
            languageId: t.language_id,
            translationText: t.translation_text,
            translationType: t.translation_type,
          })),
        },
        actor,
      ),
    );
    return c.json(
      {
        success: true as const,
        data: {
          id: media.id,
          word_id: media.wordId,
          word_class_id: media.wordClassId,
          definition: media.definition,
          order_index: media.orderIndex,
          status: media.status,
          is_verified: media.isVerified,
          is_corrected: media.isCorrected,
        },
      },
      201,
    );
  }

  async takedownWord(c: Context, id: string, body: TakedownWordBody) {
    return this.withActor(c, async (actor) => {
      await this.deps.takedownWord.execute({
        wordId: id,
        actorId: actor.userId,
        reasonCode: body.reason_code,
        note: body.note,
        requestId: actor.requestId,
      });
      return c.json({ success: true as const, data: { id, status: 'taken_down' as const } });
    });
  }

  async restoreWord(c: Context, id: string) {
    return this.withActor(c, async (actor) => {
      await this.deps.restoreWord.execute({
        wordId: id,
        actorId: actor.userId,
        requestId: actor.requestId,
      });
      return c.json({ success: true as const, data: { id, status: 'published' as const } });
    });
  }

  /** Soft-delete kata - DELETE /api/v1/admin/words/:id (07-api-delete-kata.md) */
  async deleteWord(c: Context, id: string) {
    return this.withActor(c, async (actor) => {
      await this.deps.deleteWord.execute({ wordId: id, actorId: actor.userId, requestId: actor.requestId });

      logger.info({ request_id: actor.requestId, word_id: id }, 'word soft-deleted');

      return c.json({ success: true as const, data: null });
    });
  }

  /** Mass-action kata - POST /api/v1/admin/words/bulk (delete | publish | unpublish) */
  async bulkWords(c: Context, body: BulkWordsBody) {
    return this.withActor(c, async (actor) => {
      const data = await this.deps.bulkWords.execute({
        action: body.action,
        ids: body.ids,
        actorId: actor.userId,
        actorRoles: actor.roles,
        requestId: actor.requestId,
      });

      logger.info(
        {
          request_id: actor.requestId,
          action: data.action,
          succeeded: data.succeeded,
          failed: data.failed,
        },
        'words bulk action',
      );

      return c.json({ success: true as const, data });
    });
  }

  /** Ambil user + requestId dari context, lempar 401 kalau tidak ada token */
  private async withActor<T>(
    c: Context,
    fn: (actor: { userId: string; role: string; roles: string[]; requestId?: string | null }) => Promise<T>,
  ): Promise<T> {
    const actor = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!actor) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    return fn({ userId: actor.user_id, role: actor.role, roles: actor.roles, requestId });
  }

  async wordClasses(c: Context) {
    const items = await this.deps.listWordClasses();
    return c.json({
      success: true as const,
      data: items.map((wc) => ({
        id: wc.id,
        code: wc.code,
        name: wc.name,
        alias: wc.alias,
        description: wc.description,
        parent_id: wc.parentId,
      })),
    });
  }
}

/** Cache pendek untuk GET baca kamus publik (bot & CDN ramah). */
function setPublicWordReadCache(c: Context, opts?: { privateCache?: boolean }) {
  // Query meaning / include_unverified ubah payload - jangan cache CDN bersama.
  if (opts?.privateCache) {
    c.header('Cache-Control', 'private, max-age=60');
    return;
  }
  c.header('Cache-Control', 'public, max-age=60, s-maxage=300');
}

function parseFocusMeaningId(c: Context): string | undefined {
  const raw = c.req.query('meaning')?.trim();
  return raw && raw.length > 0 ? raw : undefined;
}

function parseIncludeUnverified(c: Context): boolean {
  const raw = (c.req.query('include_unverified') ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

function toListItem(w: {
  id: string;
  lemma: string;
  languageId: string;
  languageCode: string;
  wordType: string;
  usageLabels?: string[];
  isVerified: boolean;
  status: string;
  matchedTranslation?: string;
  matchedVariant?: string;
  matchType?: 'direct' | 'related_group';
  sense?: string | null;
  updatedAt?: Date | null;
}) {
  return {
    id: w.id,
    lemma: w.lemma,
    language_id: w.languageId,
    language_code: w.languageCode,
    word_type: w.wordType,
    usage_labels: w.usageLabels ?? [],
    is_verified: w.isVerified,
    status: w.status,
    ...(w.matchedTranslation !== undefined ? { matched_translation: w.matchedTranslation } : {}),
  ...(w.matchedVariant !== undefined ? { matched_variant: w.matchedVariant } : {}),
  // PRD relasi-lemma: tandai hasil perluasan kelompok makna di /search.
  ...(w.matchType !== undefined ? { match_type: w.matchType } : {}),
  // A-Z + search: `[n] makan,[v] santap`. Null = belum ada terjemahan published.
    ...(w.sense !== undefined ? { sense: w.sense } : {}),
    ...(w.updatedAt !== undefined
      ? { updated_at: w.updatedAt ? w.updatedAt.toISOString() : null }
      : {}),
  };
}

function toLatestItem(w: LatestWordSummary) {
  return {
    id: w.id,
    lemma: w.lemma,
    language_id: w.languageId,
    language_code: w.languageCode,
    word_type: w.wordType,
    usage_labels: w.usageLabels,
    is_verified: w.isVerified,
    status: w.status,
    approved_at: w.approvedAt.toISOString(),
    sense: w.sense,
  };
}

function strField(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}
