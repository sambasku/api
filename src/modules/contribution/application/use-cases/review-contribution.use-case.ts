import { ValidationError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { ImageStoragePort } from '@/modules/image/application/ports/image-storage.port';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { NotifyWordOwnerMediaUseCase } from '@/modules/notification/application/use-cases/notify-word-owner-media.use-case';
import type { ReviewPushCooldownGate } from '@/modules/notification/application/use-cases/review-push-cooldown-gate';
import type { PublicImageStoragePort } from '@/modules/public-image/application/ports/public-image-storage.port';
import type { WordRepository } from '@/modules/word/domain/repositories/word.repository';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type { SearchMissRepository } from '@/modules/search-miss/domain/repositories/search-miss.repository';
import type { ReviewOutcome } from '../../domain/entities/contribution.entity';
import type { ContributionRepository } from '../../domain/repositories/contribution.repository';
import {
  deleteStagingWordImage,
  promoteWordImageFromStaging,
} from '../utils/promote-word-image-staging';
import {
  RecordAbuseSignalUseCase,
  safeRecordAbuseSignal,
} from '@/shared/moderation/record-abuse-signal.use-case';
import type { AutoPromoteLemmaExampleTranslationUseCase } from '@/modules/translation/application/use-cases/auto-promote-lemma-example-translation.use-case';
import type { SyncLiveWordContributionsUseCase } from './sync-live-word-contributions.use-case';

export interface ImageReviewDecision {
  imageId: string;
  decision: 'approve' | 'reject';
}

export interface CensoredImageFile {
  bytes: Uint8Array;
  mimeType: string | null;
}

export interface ReviewContributionCommand {
  contributionId: string;
  decision: 'approve' | 'reject';
  /** WAJIB untuk reject (alasan penolakan) - domain rule, bukan cuma validator */
  comment: string | null;
  actorId: string;
  requestId?: string | null;
  /** spam → catat sinyal abuse ke submittedBy. */
  reasonCode?: 'spam' | 'other' | null;
  /**
   * Hanya usulan kata + decision approve. Foto yang tidak disebut ditayangkan.
   * Pada reject seluruh kontribusi, field ini diabaikan.
   */
  imageDecisions?: ImageReviewDecision[];
  /** Bytes sensor per image id (opsional; hanya foto yang ditayangkan). */
  censoredFiles?: Record<string, CensoredImageFile>;
}

// Verifikator (admin/root/reviewer) menyetujui / menolak kontribusi
// (03-api-kontribusi-verifikasi.md). Role check ada di route; use case
// murni keputusan + audit. 404/409 dilempar repository DI DALAM transaksi.
// Gambar ImageKit staging: promote → GitHub sebelum approve; hapus saat reject.
export class ReviewContributionUseCase {
  constructor(
    private readonly contributionRepo: ContributionRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly wordRepo: WordRepository,
    private readonly publicImageStorage: PublicImageStoragePort,
    private readonly imageStorage: ImageStoragePort,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly inbox?: RecordInboxNotificationUseCase,
    private readonly pushCooldown?: ReviewPushCooldownGate,
    private readonly abuse?: RecordAbuseSignalUseCase,
    private readonly activityEvents?: RecordActivityEventUseCase,
    /** #133: approve audio pelafalan → notif pemilik kata. */
    private readonly notifyWordOwnerMedia?: NotifyWordOwnerMediaUseCase,
    /** Tutup sibling pending (ghost update) setelah kata live+verified. */
    private readonly syncContributions?: SyncLiveWordContributionsUseCase,
    /** Approve contoh + target_sentence → translations accepted (lemma_example). */
    private readonly autoPromoteLemmaExampleTranslation?: AutoPromoteLemmaExampleTranslationUseCase,
    /** Denorm Dicari warga: sync is_fulfilled / has_pending_contribution. */
    private readonly searchMissRepo?: SearchMissRepository,
  ) {}

  async execute(cmd: ReviewContributionCommand): Promise<ReviewOutcome> {
    if (cmd.decision === 'reject' && !cmd.comment?.trim()) {
      throw new ValidationError([{ field: 'comment', message: 'Alasan penolakan wajib diisi' }]);
    }

    const contrib = await this.contributionRepo.findById(cmd.contributionId);
    const rejectedImageIds =
      cmd.decision === 'approve' ? await this.rejectedWordImageIds(contrib, cmd.imageDecisions) : [];
    if (contrib) {
      await this.handleStagingImages(
        contrib.entityType,
        contrib.entityId,
        cmd.decision,
        rejectedImageIds,
        cmd.censoredFiles ?? {},
      );
    }

    // Salinan foto Jinye (GitHub) ditolak: file dihapus SETELAH keputusan tersimpan.
    const rejectedJinyeCopy =
      contrib && cmd.decision === 'reject' && contrib.entityType === 'word_image'
        ? await this.wordRepo.findWordImageById(contrib.entityId)
        : null;

    const outcome = await this.contributionRepo.review({
      contributionId: cmd.contributionId,
      decision: cmd.decision,
      reviewerId: cmd.actorId,
      comment: cmd.comment,
      ...(rejectedImageIds.length > 0 ? { rejectedImageIds } : {}),
    });

    // Soft-delete foto ditahan (stock + ImageKit) agar hilang dari GET publik.
    if (rejectedImageIds.length > 0) {
      await this.wordRepo.softDeleteWordImages(rejectedImageIds);
    }

    if (
      rejectedJinyeCopy?.sourceType === 'jinye' &&
      rejectedJinyeCopy.provider === 'github' &&
      rejectedJinyeCopy.sha &&
      !rejectedJinyeCopy.isVerified
    ) {
      await this.publicImageStorage.delete(
        rejectedJinyeCopy.providerFileId,
        rejectedJinyeCopy.sha,
      );
    }

    // Approve kata → tutup sibling pending (ghost action=update dari correct
    // lama / edit paralel) supaya antrean verifikator lain bersih.
    if (cmd.decision === 'approve' && outcome.entityType === 'word') {
      if (outcome.mergedIntoWordId && outcome.mergedIntoWordId !== outcome.entityId) {
        await this.syncContributions?.closeMerged(
          outcome.mergedIntoWordId,
          outcome.entityId,
          cmd.actorId,
        );
      } else {
        await this.syncContributions?.closeLive(outcome.entityId, cmd.actorId);
      }
    }

    // Event feed (AGENTS.md #25): approve = kejadian publik. Actor event = KONTRIBUTOR
    // (aksinya), verifikasi reviewer = event word_verified TERPISAH (#85: dua kejadian,
    // dua baris). Reject = privat, tapi event contribution_submitted yang sudah tayang
    // disembunyikan (konsisten hide vote retract).
    if (this.activityEvents && contrib) {
      if (cmd.decision === 'approve') {
        await this.emitContributionEvents(outcome, contrib.entityType);
        // word baru yang disetujui reviewer = verifikasi (#85). #56: copy beku
        // membawa nama pengusul ("Memverifikasi usulan B: ...") + event usulan
        // lama ditandai superseded → feed home 1 baris per lifecycle kata.
        if (contrib.entityType === 'word') {
          const proposedByName = await this.resolveDisplayName(outcome.contributorUserId);
          await this.activityEvents.safe({
            kind: 'word_verified',
            actorId: cmd.actorId,
            targetWordId: outcome.mergedIntoWordId ?? outcome.entityId,
            targetId: outcome.entityId,
            dedupeKey: `word_verified:${outcome.mergedIntoWordId ?? outcome.entityId}`,
            ...(proposedByName ? { proposedByName } : {}),
          });
        }
      } else if (cmd.decision === 'reject') {
        // sembunyikan event "mengusulkan kata baru" yang lama tayang
        // (hanya entityType word; anak kontribusi tak punya event submitted)
        if (contrib.entityType === 'word') {
          await this.activityEvents.safe({
            kind: 'contribution_submitted',
            actorId: outcome.contributorUserId,
            targetWordId: outcome.entityId,
            targetId: outcome.entityId,
            hidden: true,
            dedupeKey: `contribution:${outcome.entityId}`,
          });
        }
      }
    }

    // #133: approve audio pelafalan = media tayang → notif pemilik kata.
    // Contoh tidak dikirim di sini: sudah dinotif saat create (published).
    if (cmd.decision === 'approve' && outcome.entityType === 'word_audio') {
      await this.notifyWordOwnerMedia?.execute({
        entityType: 'word_audio',
        entityId: outcome.entityId,
        actorId: outcome.contributorUserId,
      });
    }

    // Approve contoh → auto-promote ke translations bila ada target_sentence.
    if (cmd.decision === 'approve' && outcome.entityType === 'example') {
      const example = await this.wordRepo.findExampleById(outcome.entityId);
      if (example) {
        await this.autoPromoteLemmaExampleTranslation?.safe({
          example,
          actorId: cmd.actorId,
        });
      }
    }

    await this.auditRepo.record({
      userId: cmd.actorId,
      action: cmd.decision,
      entityType: outcome.entityType,
      entityId: outcome.entityId,
      newData: {
        contribution_id: outcome.contributionId,
        status: outcome.status,
        comment: cmd.comment,
        reason_code: cmd.reasonCode ?? null,
        ...(rejectedImageIds.length > 0 ? { rejected_image_ids: rejectedImageIds } : {}),
      },
      requestId: cmd.requestId ?? null,
    });

    if (cmd.decision === 'reject' && cmd.reasonCode === 'spam') {
      await safeRecordAbuseSignal(this.abuse, {
        userId: outcome.contributorUserId,
        signal: 'contribution_spam_reject',
        entityType: 'contribution',
        entityId: outcome.contributionId,
        requestId: cmd.requestId,
        systemActorId: cmd.actorId,
      });
    }

    await this.inbox?.execute({
      userId: outcome.contributorUserId,
      type: cmd.decision === 'approve' ? 'contribution_approved' : 'contribution_rejected',
      targetKind: 'contribution',
      targetId: outcome.contributionId,
      actorId: cmd.actorId,
    });

    if (this.notifyUser) {
      const approved = cmd.decision === 'approve';
      const maySend =
        !this.pushCooldown ||
        (await this.pushCooldown.maySend(outcome.contributorUserId, cmd.decision));
      if (maySend) {
        // WAJIB await: di Cloudflare Workers, void/fire-and-forget sering
        // terbunuh saat response sudah dikirim. Review sedikit lebih lambat
        // (~FCM RTT) tapi push benar-benar selesai.
        await this.notifyUser.execute({
          userId: outcome.contributorUserId,
          title: approved ? 'Kontribusi disetujui' : 'Kontribusi ditolak',
            body: approved
              ? 'Usulanmu sudah disetujui dan tayang di kamus.'
              : 'Usulanmu ditolak. Buka Kontribusi Saya untuk lihat alasannya.',
          actorId: cmd.actorId,
          data: {
            type: approved ? 'contribution_approved' : 'contribution_rejected',
            target_kind: 'contribution',
            target_id: outcome.contributionId,
            contribution_id: outcome.contributionId,
            entity_type: outcome.entityType,
            entity_id: outcome.entityId,
          },
        });
        // Touch setelah memutuskan kirim (termasuk self-skip / no-token di
        // NotifyUserUseCase) agar review beruntun tidak spam attempt.
        if (cmd.actorId !== outcome.contributorUserId) {
          await this.pushCooldown?.touchAfterSend(outcome.contributorUserId, cmd.decision);
        }
      }
    }

    // Denorm search-miss: pending clear / fulfilled setelah approve kata.
    if (this.searchMissRepo && contrib?.searchMissId) {
      try {
        await this.searchMissRepo.syncFlags(contrib.searchMissId);
        if (cmd.decision === 'approve' && contrib.entityType === 'word') {
          const liveId = outcome.mergedIntoWordId ?? outcome.entityId;
          const live = await this.wordRepo.findById(liveId);
          if (live) {
            await this.searchMissRepo.syncFlagsForWord({
              id: live.id,
              lemma: live.lemma,
            });
          }
        }
      } catch (err) {
        console.error('[search-miss] syncFlags after review gagal (diabaikan):', err);
      }
    }

    return outcome;
  }

  /**
   * Keputusan foto hanya pada approve usulan kata. Tolak seluruh kontribusi
   * mengabaikan peta (semua staging ikut dihapus).
   */
  private async rejectedWordImageIds(
    contrib: { entityType: string; entityId: string } | null,
    decisions: ImageReviewDecision[] | undefined,
  ): Promise<string[]> {
    if (!decisions?.length || !contrib) return [];
    if (contrib.entityType !== 'word') {
      throw new ValidationError([
        { field: 'image_decisions', message: 'Keputusan foto hanya berlaku untuk usulan kata' },
      ]);
    }

    const seen = new Set<string>();
    for (const [index, item] of decisions.entries()) {
      if (seen.has(item.imageId)) {
        throw new ValidationError([
          {
            field: `image_decisions.${index}.image_id`,
            message: 'Foto ini sudah ada di daftar keputusan',
          },
        ]);
      }
      seen.add(item.imageId);
    }

    const images = await this.wordRepo.listWordImages(contrib.entityId);
    const owned = new Set(images.map((img) => img.id));
    for (const [index, item] of decisions.entries()) {
      if (!owned.has(item.imageId)) {
        throw new ValidationError([
          {
            field: `image_decisions.${index}.image_id`,
            message: 'Foto tidak termasuk pada kata ini',
          },
        ]);
      }
    }

    return decisions.filter((item) => item.decision === 'reject').map((item) => item.imageId);
  }

  private async handleStagingImages(
    entityType: string,
    entityId: string,
    decision: 'approve' | 'reject',
    rejectedImageIds: readonly string[],
    censoredFiles: Record<string, CensoredImageFile>,
  ): Promise<void> {
    const withheld = new Set(rejectedImageIds);
    const stagingList =
      entityType === 'word_image'
        ? await this.stagingForWordImage(entityId)
        : entityType === 'word'
          ? await this.wordRepo.listStagingWordImages(entityId)
          : [];

    const softDeleteIds: string[] = [];

    for (const img of stagingList) {
      if (img.provider !== 'imagekit') continue;
      const staging = {
        id: img.id,
        url: img.url,
        provider: img.provider,
        providerFileId: img.providerFileId,
      };

      // Tolak seluruh kontribusi, atau foto ini ditahan saat setujui kata.
      if (decision === 'reject' || withheld.has(img.id)) {
        await deleteStagingWordImage(staging, this.imageStorage);
        if (decision === 'reject' && entityType === 'word_image') {
          softDeleteIds.push(img.id);
        }
        continue;
      }

      const censored = censoredFiles[img.id];
      const promoted = await promoteWordImageFromStaging(staging, this.publicImageStorage, {
        bytes: censored?.bytes,
        mimeType: censored?.mimeType,
      });
      await this.wordRepo.applyPromotedWordImage(img.id, promoted);
      await deleteStagingWordImage(staging, this.imageStorage);
    }

    if (softDeleteIds.length > 0) {
      await this.wordRepo.softDeleteWordImages(softDeleteIds);
    }
  }

  private async stagingForWordImage(imageId: string) {
    const img = await this.wordRepo.findWordImageById(imageId);
    if (!img || img.provider !== 'imagekit' || img.isVerified) return [];
    return [img];
  }

  /**
   * #56: nama tampilan pengusul utk copy beku event verifikasi. Sekali
   * select per approve (bukan per baris feed) - bukan N+1 read-path.
   */
  private async resolveDisplayName(userId: string | null | undefined): Promise<string | null> {
    if (!userId) return null;
    try {
      const { db } = await import('@/shared/database/drizzle/client');
      const { users } = await import('@/shared/database/drizzle/schema');
      const { eq } = await import('drizzle-orm');
      const [row] = await db
        .select({ displayName: users.displayName, username: users.username })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row?.displayName || row?.username || null;
    } catch {
      return null;
    }
  }

  /**
   * Event feed per jenis kontribusi yang disetujui. `word` = kata baru tayang
   * (word_created); anak kontribusi (foto/suara/cara baca/contoh) =
   * contribution_* oleh kontributor, wordId diresolve lewat tabel anak.
   * Merge kata (entityId pindah ke kata tujuan) tetap satu event ke kata tujuan.
   */
  private async emitContributionEvents(
    outcome: ReviewOutcome,
    entityType: string,
  ): Promise<void> {
    if (!this.activityEvents) return;
    const kindByEntity: Record<
      string,
      'word_created' | 'contribution_image' | 'contribution_audio' | 'contribution_pron' | 'contribution_example'
    > = {
      word: 'word_created',
      word_image: 'contribution_image',
      word_audio: 'contribution_audio',
      pronunciation: 'contribution_pron',
      example: 'contribution_example',
    };
    const kind = kindByEntity[entityType];
    if (!kind) return; // meaning dsb: makna melekat kata, tanpa event sendiri
    await this.activityEvents.safe({
      kind,
      actorId: outcome.contributorUserId,
      targetWordId: outcome.mergedIntoWordId ?? outcome.entityId,
      targetId: outcome.entityId,
      // Samakan format dengan backfill section 1 (idempoten lintas jalur).
      dedupeKey: `contribution:${entityType}:${outcome.entityId}`,
    });
  }
}
