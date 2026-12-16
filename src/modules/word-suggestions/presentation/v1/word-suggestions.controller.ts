import type { Context } from 'hono';
import type { z } from 'zod';
import type { WordSuggestionRepositoryImpl } from '../../infrastructure/word-suggestion.repository.impl';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { CreateSuggestionRequest } from './validators/suggestion.validator';
import {
  approveSuggestionBodySchema,
  mapProposedChanges,
  resolveReasonFields,
  createSuggestionResponseSchema,
  suggestionListResponseSchema,
  suggestionDetailResponseSchema,
  approveResponseSchema,
  rejectResponseSchema,
  changeHistoryResponseSchema,
} from './validators/suggestion.validator';
import { assertCanContribute } from '@/modules/word/application/utils/assert-can-contribute';
import { ValidationError } from '@/shared/errors/app-error';
import { hasFeedExcludedUsageLabels } from '@/shared/constants/usage-labels';
import type { CommentBlocklistRepository } from '@/modules/comment-blocklist/domain/repositories/comment-blocklist.repository';
import {
  WORD_SUGGESTION_GROUP_EVENT_KEY,
  type ExplorationGroupNotifier,
} from '@/modules/wa/application/ports/exploration-group-notifier.port';
import { composeReasonDisplay } from '../../domain/entities/word-suggestion.entity';
import { checkSuggestionCategoryShape } from '../../application/utils/suggestion-category-shape';
import { censorSuggestionText } from '../../application/utils/suggestion-blocklist';

type ApproveSuggestionBody = {
  comment?: string;
  image_decisions?: { key: string; decision: 'approve' | 'reject' }[];
};

type CensoredSuggestionFile = { bytes: Uint8Array; mimeType: string | null };

/**
 * JSON atau multipart: comment, image_decisions (JSON string),
 * file_<key> = bytes sensor (indeks add atau provider_file_id).
 */
async function parseApproveSuggestionPayload(c: Context): Promise<{
  body: ApproveSuggestionBody;
  censoredFiles: Record<string, CensoredSuggestionFile>;
}> {
  const contentType = c.req.header('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    const raw = await c.req.json().catch(() => ({}));
    const parsed = approveSuggestionBodySchema.safeParse(raw);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'body',
          message: i.message,
        })),
      );
    }
    return { body: parsed.data, censoredFiles: {} };
  }

  const form = await c.req.parseBody({ all: true });
  const commentRaw = form['comment'];
  const decisionsRaw = form['image_decisions'];
  let imageDecisions: unknown;
  if (typeof decisionsRaw === 'string' && decisionsRaw.trim()) {
    try {
      imageDecisions = JSON.parse(decisionsRaw) as unknown;
    } catch {
      throw new ValidationError([
        { field: 'image_decisions', message: 'Format keputusan foto tidak valid' },
      ]);
    }
  }
  const rawBody = {
    comment: typeof commentRaw === 'string' ? commentRaw : undefined,
    image_decisions: imageDecisions,
  };
  const parsed = approveSuggestionBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      })),
    );
  }

  const censoredFiles: Record<string, CensoredSuggestionFile> = {};
  for (const [key, part] of Object.entries(form)) {
    if (!key.startsWith('file_') || typeof part === 'string') continue;
    const fileKey = key.slice('file_'.length);
    if (!fileKey || fileKey.length > 255) continue;
    const file = part as File;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0) continue;
    censoredFiles[fileKey] = { bytes, mimeType: file.type || null };
  }

  return { body: parsed.data, censoredFiles };
}

export interface WordSuggestionControllerDeps {
  repository: WordSuggestionRepositoryImpl;
  inbox?: RecordInboxNotificationUseCase;
  blocklist?: Pick<CommentBlocklistRepository, 'listAllActiveWords'>;
  groupNotifier?: ExplorationGroupNotifier;
}

export class WordSuggestionController {
  constructor(private deps: WordSuggestionControllerDeps) {}

  async createSuggestion(c: Context, body: CreateSuggestionRequest, userId: string, wordId: string, actorRole?: string) {
    await assertCanContribute(userId);
    const { reasonCode, reasonText } = resolveReasonFields(body);
    let proposed = mapProposedChanges(body.proposed_changes);

    const shapeIssues = checkSuggestionCategoryShape(reasonCode, proposed);
    if (shapeIssues.length > 0) throw new ValidationError(shapeIssues);

    let finalReasonText = reasonText;
    // Kata berlabel kasar/tabu/seksual/diskriminatif memang isi kamus dan
    // tidak pernah tampil di feed: tidak disaring.
    if (this.deps.blocklist) {
      const labels = await this.deps.repository.getWordUsageLabels(wordId);
      if (!hasFeedExcludedUsageLabels(labels)) {
        const blocked = await this.deps.blocklist.listAllActiveWords();
        const censored = censorSuggestionText(proposed, reasonText, blocked);
        if (censored.issues.length > 0) throw new ValidationError(censored.issues);
        proposed = censored.changes;
        finalReasonText = censored.reasonText;
      }
    }
    const reasonDisplay = composeReasonDisplay(reasonCode, finalReasonText);

    const suggestion = await this.deps.repository.createSuggestion(
      userId,
      wordId,
      proposed,
      reasonDisplay,
      reasonCode,
      actorRole,
    );
    const approved = suggestion.status === 'approved';
    // Self-apply verifikator (approved) tidak masuk antrean: tidak perlu kabar grup.
    if (!approved) {
      try {
        await this.deps.groupNotifier?.notify({
          jenis: 'Usul edit kata',
          name: suggestion.wordLemma ?? '',
          userId,
          eventKey: WORD_SUGGESTION_GROUP_EVENT_KEY,
        });
      } catch {
        // Gagal kirim grup tidak membatalkan usulan.
      }
    }
    return c.json(
      createSuggestionResponseSchema.parse({
        success: true,
        data: {
          suggestion_id: suggestion.id,
          word_id: suggestion.wordId,
          word_lemma: suggestion.wordLemma ?? '',
          status: suggestion.status,
          created_at: suggestion.createdAt.toISOString(),
          message: approved
            ? 'Perubahan langsung diterapkan.'
            : 'Usul perubahan berhasil dikirim. Terima kasih!',
        },
      }),
      201,
    );
  }

  async listSuggestions(c: Context, limit: number, cursor?: string, status?: string) {
    const result = await this.deps.repository.listSuggestions({
      status: status as 'pending' | 'approved' | 'rejected' | 'corrected' | undefined,
      limit,
      cursor,
    });
    return c.json(
      suggestionListResponseSchema.parse({
        success: true,
        data: result.items.map((item) => ({
          id: item.id,
          word_id: item.wordId,
          word_lemma: item.wordLemma,
          contributor_id: item.contributorId,
          contributor_username: item.contributorUsername,
          contributor_display_name: item.contributorDisplayName,
          reason: item.reason,
          reason_code: item.reasonCode,
          status: item.status,
          created_at: item.createdAt.toISOString(),
          summary_changes: {
            lemma: item.summaryChanges.lemma,
            notes: item.summaryChanges.notes,
            word_type: item.summaryChanges.wordType,
            meanings_count: item.summaryChanges.meaningsCount,
            examples_count: item.summaryChanges.examplesCount,
            pronunciations_count: item.summaryChanges.pronunciationsCount,
            categories_added: item.summaryChanges.categoriesAdded,
            categories_removed: item.summaryChanges.categoriesRemoved,
            usage_labels_added: item.summaryChanges.usageLabelsAdded,
            usage_labels_removed: item.summaryChanges.usageLabelsRemoved,
            relations_count: item.summaryChanges.relationsCount,
            variants_count: item.summaryChanges.variantsCount,
            images_count: item.summaryChanges.imagesCount,
            groups_count: item.summaryChanges.groupsCount,
          },
        }) satisfies z.infer<typeof suggestionListResponseSchema>['data'][number]),
        meta: {
          limit,
          next_cursor: result.nextCursor,
          has_more: result.hasMore,
        },
      }),
    );
  }

  async getSuggestionDetail(c: Context, id: string): Promise<Response> {
    const detail = await this.deps.repository.getSuggestionDetail(id);
    if (!detail) {
      return c.json(
        {
          success: false,
          error_code: 'SUGGESTION_NOT_FOUND',
          message: 'Usulan tidak ditemukan',
          details: null,
        },
        404,
      );
    }
    return c.json(
      suggestionDetailResponseSchema.parse({
        success: true,
        data: {
          suggestion: {
            id: detail.suggestion.id,
            word_id: detail.suggestion.wordId,
            word_lemma: detail.suggestion.wordLemma,
            contributor_id: detail.suggestion.userId,
            contributor_username: detail.suggestion.contributorUsername,
            contributor_display_name: detail.suggestion.contributorDisplayName ?? null,
            reason: detail.suggestion.reason,
            reason_code: detail.suggestion.reasonCode,
            proposed_changes: detail.suggestion.proposedChanges,
            status: detail.suggestion.status,
            created_at: detail.suggestion.createdAt.toISOString(),
          },
          current_word: {
            lemma: detail.currentWord.lemma,
            notes: detail.currentWord.notes,
            word_type: detail.currentWord.wordType,
            meanings: detail.currentWord.meanings.map((m) => ({
              id: m.id,
              word_class: m.wordClass.code ? m.wordClass : null,
              definition: m.definition,
              translations: m.translations.map((t) => ({
                translation_text: t.translationText,
              })),
            })),
            examples: detail.currentWord.examples.map((ex) => ({
              id: ex.id,
              meaning_id: ex.meaningId,
              source_sentence: ex.sourceSentence,
              target_sentence: ex.targetSentence,
            })),
            pronunciations: detail.currentWord.pronunciations.map((p) => ({
              id: p.id,
              notation: p.notation,
              value: p.value,
              dialect_id: p.dialectId,
            })),
            category_ids: detail.currentWord.categoryIds,
            usage_labels: detail.currentWord.usageLabels,
            relations: detail.currentWord.relations.map((r) => ({
              relation_type: r.relationType,
              word_id: r.wordId,
              lemma: r.lemma,
            })),
            variants: detail.currentWord.variants.map((v) => ({
              form: v.form,
              variant_type: v.variantType,
              dialect_id: v.dialectId,
            })),
            // PRD relasi-lemma: schema detail wajib `groups` (array, bisa kosong).
            groups: detail.currentWord.groups.map((g) => ({
              group_id: g.groupId,
              name: g.name,
              member_word_ids: g.memberWordIds,
            })),
            images: detail.currentWord.images.map((i) => ({
              id: i.id,
              url: i.url,
              is_primary: i.isPrimary,
              alt_text: i.altText,
            })),
          },
          diff: {
            lemma: detail.diff.lemma,
            notes: detail.diff.notes,
            word_type: detail.diff.wordType,
            meanings: detail.diff.meanings.map((m) => ({
              meaning_id: m.meaningId,
              changes: m.changes,
            })),
            examples: detail.diff.examples.map((ex) => ({
              example_id: ex.exampleId,
              changes: ex.changes,
            })),
            pronunciations: detail.diff.pronunciations.map((p) => ({
              pronunciation_id: p.pronunciationId,
              changes: p.changes,
            })),
            categories: detail.diff.categories,
            usage_labels: detail.diff.usageLabels,
            relations: {
              added: detail.diff.relations.added.map((r) => ({
                relation_type: r.relationType,
                ...(r.wordId ? { word_id: r.wordId } : {}),
                lemma: r.lemma,
                ...(r.newWord ? { new_word: true } : {}),
              })),
              removed: detail.diff.relations.removed.map((r) => ({
                relation_type: r.relationType,
                word_id: r.wordId,
                lemma: r.lemma,
              })),
            },
            variants: {
              added: detail.diff.variants.added.map((v) => ({
                form: v.form,
                variant_type: v.variantType,
              })),
              removed: detail.diff.variants.removed.map((v) => ({
                form: v.form,
                variant_type: v.variantType,
              })),
            },
            // PRD relasi-lemma: schema detail wajib `groups` (joined/left/created).
            groups: {
              joined: detail.diff.groups.joined.map((g) => ({
                group_id: g.groupId,
                name: g.name,
              })),
              left: detail.diff.groups.left.map((g) => ({
                group_id: g.groupId,
                name: g.name,
              })),
              created: detail.diff.groups.created.map((g) => ({
                name: g.name,
                member_lemmas: g.memberLemmas,
                ...(g.newWordLemmas?.length
                  ? { new_word_lemmas: g.newWordLemmas }
                  : {}),
              })),
            },
            images: {
              added: detail.diff.images.added.map((i) => ({
                url: i.url,
                is_primary: i.isPrimary,
                provider: i.provider ?? null,
                provider_file_id: i.providerFileId ?? null,
              })),
              removed: detail.diff.images.removed.map((i) => ({ image_id: i.imageId })),
              set_primary: detail.diff.images.setPrimary.map((i) => ({ image_id: i.imageId })),
            },
          },
        },
      }),
    );
  }

  async approveSuggestion(c: Context, id: string, userId: string): Promise<Response> {
    const { body, censoredFiles } = await parseApproveSuggestionPayload(c);
    const existing = await this.deps.repository.findById(id);
    const result = await this.deps.repository.approveSuggestion(id, userId, body.comment, {
      decisions: body.image_decisions,
      censoredFiles: Object.keys(censoredFiles).length > 0 ? censoredFiles : undefined,
    });
    if (existing) {
      await this.deps.inbox?.execute({
        userId: existing.userId,
        type: 'suggestion_approved',
        targetKind: 'suggestion',
        targetId: id,
        actorId: userId,
      });
    }
    return c.json(
      approveResponseSchema.parse({
        success: true,
        data: {
          suggestion_id: id,
          word_id: result.wordId,
          word_lemma: result.wordLemma,
          status: 'approved',
          changes_applied: result.changesApplied,
          skipped_duplicates: result.skippedDuplicates.map((row) => ({
            meaning_id: row.meaningId,
            definition: row.definition,
            translation_text: row.translationText,
          })),
          message: 'Usulan telah disetujui dan diterapkan.',
        },
      }),
    );
  }

  async rejectSuggestion(
    c: Context,
    id: string,
    userId: string,
    comment: string,
  ): Promise<Response> {
    const existing = await this.deps.repository.findById(id);
    await this.deps.repository.rejectSuggestion(id, userId, comment);
    if (existing) {
      await this.deps.inbox?.execute({
        userId: existing.userId,
        type: 'suggestion_rejected',
        targetKind: 'suggestion',
        targetId: id,
        actorId: userId,
      });
    }
    return c.json(
      rejectResponseSchema.parse({
        success: true,
        data: { suggestion_id: id, status: 'rejected' },
      }),
    );
  }

  async correctSuggestion(
    c: Context,
    id: string,
    userId: string,
    correctedChangesRaw: CreateSuggestionRequest['proposed_changes'],
    publish: boolean,
    comment?: string,
  ) {
    const existing = await this.deps.repository.findById(id);
    const corrected = mapProposedChanges(correctedChangesRaw);
    const result = await this.deps.repository.correctSuggestion(
      id,
      userId,
      corrected,
      publish,
      comment,
    );
    if (existing && result.status === 'corrected') {
      await this.deps.inbox?.execute({
        userId: existing.userId,
        type: 'suggestion_corrected',
        targetKind: 'suggestion',
        targetId: id,
        actorId: userId,
      });
    }
    return c.json({
      success: true,
      data: {
        suggestion_id: id,
        status: result.status,
        applied: result.applied,
        changes_applied: result.changesApplied,
        word_lemma: result.wordLemma,
        message: result.applied
          ? 'Koreksi diterapkan dan usulan disetujui.'
          : 'Koreksi diterima, menunggu persetujuan lebih lanjut.',
      },
    });
  }

  async getChangeHistory(
    c: Context,
    wordId: string,
    limit: number,
    cursor?: string,
  ): Promise<Response> {
    const result = await this.deps.repository.getChangeHistory(wordId, limit, cursor);
    return c.json(
      changeHistoryResponseSchema.parse({
        success: true,
        data: result.items.map((item) => ({
          id: item.id,
          timestamp: item.timestamp.toISOString(),
          actor: {
            user_id: item.actorUserId,
            username: item.actorUsername,
            display_name: item.actorDisplayName,
          },
          type: item.type,
          entity: item.entity,
          action: item.action,
          action_label: item.actionLabel,
          changes: item.changes.map((ch) => ({
            entity: ch.entity,
            field: ch.field,
            ...(ch.context ? { context: ch.context } : {}),
            ...(ch.changeKind ? { change_kind: ch.changeKind } : {}),
            old_value: ch.oldValue,
            new_value: ch.newValue,
            display_old: ch.displayOld,
            display_new: ch.displayNew,
          })),
          source: item.source
            ? {
                suggestion_id: item.source.suggestionId,
                suggested_by: {
                  user_id: item.source.suggestedByUserId,
                  username: item.source.suggestedByUsername,
                  display_name: item.source.suggestedByDisplayName,
                },
                reason: item.source.reason,
                reviewer: item.source.reviewerUserId
                  ? {
                      user_id: item.source.reviewerUserId,
                      username: item.source.reviewerUsername,
                      display_name: item.source.reviewerDisplayName,
                    }
                  : null,
                review_comment: item.source.reviewComment,
              }
            : null,
        })),
        meta: {
          limit,
          next_cursor: result.nextCursor,
          has_more: result.hasMore,
        },
      }),
    );
  }
}
