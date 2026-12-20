import { NotFoundError, ValidationError } from '@/shared/errors/app-error';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import type { WordVotePushCooldownGate } from '@/modules/notification/application/use-cases/word-vote-push-cooldown-gate';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import type {
  ToggleVoteResult,
  VoteRepository,
  VoteTargetType,
} from '../../domain/repositories/vote.repository';
import type { ApplyMeaningVoteTrustUseCase } from './apply-meaning-vote-trust.use-case';

export interface ToggleVoteCommand {
  userId: string;
  targetType: VoteTargetType;
  targetId: string;
  value: 1 | -1;
  /** Dari JWT azp - atribusi klien */
  clientId?: string | null;
}

/** Hasil toggle + target efektif (setelah remap word→meaning, 52). */
export interface ToggleVoteWireResult extends ToggleVoteResult {
  targetType: VoteTargetType;
  targetId: string;
}

const WORD_VOTE_TITLE = 'Vote baru';

function wordVoteBody(
  displayName: string,
  lemma: string,
  value: 1 | -1,
): string {
  const arah = value === 1 ? 'upvote' : 'downvote';
  return `${displayName} memberi ${arah} pada "${lemma}".`;
}

// Toggle vote (08-api-upvote-downvote.md): vote searah kedua kali = batal,
// beda arah = replace - server yang memutuskan, client hanya mengirim arah
// yang dipilih user. TANPA audit (KEPUTUSAN PRODUK: volume tinggi, bukan
// aksi admin; analitik cukup dari tabel votes sendiri).
//
// KEPUTUSAN PRODUK: target `discussion` (pertanyaan) upvote-only -
// downvote ditolak (komunitas minta jawaban, bukan konten yang di-downvote).
//
// 52: target_type word (mobile ≤ v0.4.0) di-remap ke makna - tidak menulis
// entity_type=word baru. Dual-id: target_id boleh meaning id.
//
// Setelah cast (bukan unvote): inbox + push ke pemilik kata induk (best-effort),
// cooldown Skip per user (default 3 menit). Inbox tidak di-throttle.
export class ToggleVoteUseCase {
  constructor(
    private readonly voteRepo: VoteRepository,
    private readonly userRepo?: UserRepository,
    private readonly inbox?: RecordInboxNotificationUseCase,
    private readonly notifyUser?: NotifyUserUseCase,
    private readonly pushCooldown?: WordVotePushCooldownGate,
    private readonly activityEvents?: RecordActivityEventUseCase,
    private readonly meaningVoteTrust?: ApplyMeaningVoteTrustUseCase,
  ) {}

  async execute(cmd: ToggleVoteCommand): Promise<ToggleVoteWireResult> {
    if (cmd.targetType === 'discussion' && cmd.value === -1) {
      throw new ValidationError([
        {
          field: 'value',
          message: 'Pertanyaan diskusi hanya bisa di-upvote',
        },
      ]);
    }
    if (cmd.targetType === 'jinye' && cmd.value === -1) {
      throw new ValidationError([
        {
          field: 'value',
          message: 'Jinye hanya bisa di-upvote',
        },
      ]);
    }

    let targetType = cmd.targetType;
    let targetId = cmd.targetId;

    // 52: client lama kirim word → remap ke makna (flow baru).
    if (cmd.targetType === 'word') {
      const resolved = await this.voteRepo.resolveLegacyWordVoteTarget(cmd.targetId);
      if (!resolved) {
        throw new NotFoundError(
          'VOTE_TARGET_NOT_FOUND',
          'Target vote tidak ditemukan atau sudah dihapus',
        );
      }
      targetType = 'meaning';
      targetId = resolved.meaningId;
    }

    const target = { entityType: targetType, entityId: targetId };

    // Eksistensi target hanya dicek di endpoint tulis ini - vote ke target
    // yang sudah dihapus → 404 (endpoint counts sengaja tidak mengecek).
    if (!(await this.voteRepo.targetExists(target))) {
      throw new NotFoundError('VOTE_TARGET_NOT_FOUND', 'Target vote tidak ditemukan atau sudah dihapus');
    }

    const result = await this.voteRepo.toggle(
      cmd.userId,
      target,
      cmd.value,
      cmd.clientId ?? null,
    );

    if (result.myVote !== null) {
      // Satu resolve pemilik/lemma untuk feed + notify (hindari query ganda).
      const feedTargetTypes: VoteTargetType[] = ['comment', 'meaning'];
      const resolved =
        this.activityEvents || this.inbox || this.notifyUser
          ? await this.voteRepo
              .resolveWordOwnerForVoteTarget({
                entityType: targetType,
                entityId: targetId,
              })
              .catch(() => null)
          : null;
      if (
        this.activityEvents &&
        feedTargetTypes.includes(targetType) &&
        resolved?.wordId
      ) {
        // Copy feed dibekukan di momen kejadian (#94): arah dari nilai vote
        // final (bukan live read saat render) - flip arah menimpa lewat
        // dedupe key sama. Format selaras publicSummary profil.
        const payload =
          result.myVote === -1
            ? `"${resolved.lemma}" perlu dicek ulang`
            : `"${resolved.lemma}" sudah pas`;
        await this.activityEvents.safe({
          kind: targetType === 'meaning' ? 'vote_meaning' : 'vote_comment',
          actorId: cmd.userId,
          targetWordId: resolved.wordId,
          targetId,
          // Satu event per user+target terakhir: flip arah menimpa copy.
          dedupeKey: `vote:${cmd.userId}:${targetType}:${targetId}`,
          payload,
        });
      }
      await this.notifyWordOwner({
        actorId: cmd.userId,
        targetType,
        targetId,
        value: result.myVote,
        resolved,
      });
    } else if (
      this.activityEvents &&
      (targetType === 'comment' || targetType === 'meaning')
    ) {
      // Unvote: baris vote dihapus hard - event feed-nya disembunyikan
      // (bukan dihapus; submit ulang menampilkan kembali, lihat dedupeKey).
      await this.activityEvents.safeVoteVisibility(
        cmd.userId,
        targetType,
        targetId,
      );
    }

    // G2: auto-verif / needs_review setelah counts final (termasuk unvote).
    if (targetType === 'meaning' && this.meaningVoteTrust) {
      await this.meaningVoteTrust
        .execute({
          meaningId: targetId,
          upvotes: result.upvotes,
          downvotes: result.downvotes,
          actorId: cmd.userId,
        })
        .catch((err) => {
          console.error(
            JSON.stringify({
              level: 'error',
              time: new Date().toISOString(),
              msg: 'meaning vote trust apply failed',
              meaning_id: targetId,
              actor_id: cmd.userId,
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        });
    }

    return { ...result, targetType, targetId };
  }

  private async notifyWordOwner(input: {
    actorId: string;
    targetType: VoteTargetType;
    targetId: string;
    value: 1 | -1;
    /** Hasil resolve dari execute - hindari query ulang. */
    resolved?: Awaited<
      ReturnType<VoteRepository['resolveWordOwnerForVoteTarget']>
    > | null;
  }): Promise<void> {
    if (!this.inbox && !this.notifyUser) return;

    try {
      const resolved =
        input.resolved !== undefined
          ? input.resolved
          : await this.voteRepo.resolveWordOwnerForVoteTarget({
              entityType: input.targetType,
              entityId: input.targetId,
            });
      if (!resolved?.ownerUserId) return;
      if (resolved.ownerUserId === input.actorId) return;
      if (
        resolved.ownerUserId === ANONIM_USER_ID ||
        resolved.ownerUserId === CSV_IMPORTER_USER_ID
      ) {
        return;
      }

      let displayName = 'Seseorang';
      if (this.userRepo) {
        const actor = await this.userRepo.findById(input.actorId);
        if (actor) {
          displayName = actor.displayName?.trim() || actor.username;
        }
      }

      const title = WORD_VOTE_TITLE;
      const body = wordVoteBody(displayName, resolved.lemma, input.value);

      if (this.inbox) {
        await this.inbox.execute({
          userId: resolved.ownerUserId,
          type: 'word_vote',
          targetKind: 'word',
          targetId: resolved.wordId,
          actorId: input.actorId,
          title,
          body,
          refreshOnConflict: true,
          actionKind: 'word',
          actionValue: resolved.wordId,
        });
      }

      if (this.notifyUser) {
        const maySend =
          !this.pushCooldown || (await this.pushCooldown.maySend(resolved.ownerUserId));
        if (maySend) {
          await this.notifyUser.execute({
            userId: resolved.ownerUserId,
            title,
            body,
            actorId: input.actorId,
            data: {
              type: 'word_vote',
              target_kind: 'word',
              target_id: resolved.wordId,
              action_kind: 'word',
              action_value: resolved.wordId,
            },
          });
          await this.pushCooldown?.touchAfterSend(resolved.ownerUserId);
        }
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          msg: 'word vote notify failed',
          target_type: input.targetType,
          target_id: input.targetId,
          actor_id: input.actorId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
}
