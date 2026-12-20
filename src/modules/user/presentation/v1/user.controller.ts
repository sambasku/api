import type { Context } from 'hono';
import { BadRequestError, UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables } from '@/shared/types';
import type { GetPublicProfileUseCase } from '../../application/use-cases/get-public-profile.use-case';
import type { GetPublicActivityUseCase } from '../../application/use-cases/get-public-activity.use-case';
import type { SuggestMentionUsersUseCase } from '../../application/use-cases/suggest-mention-users.use-case';
import type { MentionUserRow } from '../../domain/entities/public-profile.entity';
import type { UploadAvatarUseCase } from '../../application/use-cases/upload-avatar.use-case';
import type { DeleteAvatarUseCase } from '../../application/use-cases/delete-avatar.use-case';
import type {
  GetMyProfileUseCase,
  MyProfileResult,
  UpdateMyProfileUseCase,
} from '../../application/use-cases/update-my-profile.use-case';
import { MAX_IMAGE_BYTES } from '@/modules/public-image/application/utils/validate-image-file';
import type { UpdateMyProfileBody } from './validators/update-my-profile.validator';
import type { PublicActivityQuery } from './validators/public-profile.validator';
import {
  levelingToWire,
  type TitleCode,
} from '@/modules/leveling/domain/leveling';
import type { PublicProfileLeveling } from '../../domain/entities/public-profile.entity';

function toLevelingWire(leveling: PublicProfileLeveling) {
  return levelingToWire({
    ...leveling,
    titleCode: leveling.titleCode as TitleCode,
  });
}

function toMyProfileWire(profile: MyProfileResult) {
  return {
    username: profile.username,
    display_name: profile.displayName,
    bio: profile.bio,
    speaker_status: profile.speakerStatus,
    region_id: profile.regionId,
    village_id: profile.villageId,
    avatar_url: profile.avatarUrl,
    has_read_contribution_guide: profile.hasReadContributionGuide,
    requires_consent: profile.requiresConsent,
    leveling: toLevelingWire(profile.leveling),
    notify_streak_reminder: profile.notifyStreakReminder,
    notify_level_up: profile.notifyLevelUp,
    is_verifier: profile.isVerifier,
    is_sponsor: profile.isSponsor,
    sponsor_tier: profile.sponsorTier,
    displayed_role_badge: profile.displayedRoleBadge,
    username_changed_at: profile.usernameChangedAt?.toISOString() ?? null,
    username_change_allowed_at:
      profile.usernameChangeAllowedAt?.toISOString() ?? null,
    username_change_cooldown_days: profile.usernameChangeCooldownDays,
    phone: profile.phone,
  };
}

export class UserController {
  constructor(
    private readonly deps: {
      getPublicProfile: GetPublicProfileUseCase;
      getPublicActivity: GetPublicActivityUseCase;
      suggestMention: SuggestMentionUsersUseCase;
      uploadAvatar: UploadAvatarUseCase;
      deleteAvatar: DeleteAvatarUseCase;
      getMyProfile: GetMyProfileUseCase;
      updateMyProfile: UpdateMyProfileUseCase;
    },
  ) {}

  async publicProfile(c: Context, username: string) {
    const viewerId =
      (c as Context<{ Variables: AppVariables }>).get('user')?.user_id ?? null;
    const profile = await this.deps.getPublicProfile.execute(username, viewerId);
    c.header('Vary', 'Authorization');

    return c.json({
      success: true as const,
      data: {
        user_id: profile.userId,
        username: profile.username,
        display_name: profile.displayName,
        bio: profile.bio,
        speaker_status: profile.speakerStatus,
        roles: profile.roles,
        role: profile.role,
        is_verifier: profile.isVerifier,
        is_sponsor: profile.isSponsor,
        sponsor_tier: profile.sponsorTier,
        displayed_role_badge: profile.displayedRoleBadge,
        joined_at: profile.joinedAt.toISOString(),
        avatar_url: profile.avatarUrl,
        active_border_url: profile.activeBorderUrl ?? null,
        active_border_asset_kind: profile.activeBorderAssetKind ?? null,
        stats: {
          contributions_approved: profile.stats.contributionsApproved,
          words_approved: profile.stats.wordsApproved,
          corrections_approved: profile.stats.correctionsApproved,
          verifications_done: profile.stats.verificationsDone,
          comments_published: profile.stats.commentsPublished,
        },
        leveling: toLevelingWire(profile.leveling),
        is_following: profile.isFollowing,
        followers_count: profile.followersCount,
        following_count: profile.followingCount,
        notify_bekesah: profile.notifyBekesah,
      },
    });
  }

  async publicActivity(c: Context, username: string, query: PublicActivityQuery) {
    const viewerUserId =
      (c as Context<{ Variables: AppVariables }>).get('user')?.user_id ?? null;
    const result = await this.deps.getPublicActivity.execute(
      username,
      {
        kind: query.kind,
        exploreType: query.explore_type,
        limit: query.limit,
        cursor: query.cursor,
      },
      viewerUserId,
    );
    c.header('Vary', 'Authorization');
    return c.json({
      success: true as const,
      data: {
        items: result.items.map((item) => ({
          id: item.id,
          kind: item.kind,
          occurred_at: item.occurredAt.toISOString(),
          word_id: item.wordId,
          target_type: item.targetType,
          lemma: item.lemma,
          summary: item.summary,
          visibility: item.visibility ?? 'public',
          ...(item.previewImageUrl
            ? { preview_image_url: item.previewImageUrl }
            : {}),
          ...(item.mode ? { mode: item.mode } : {}),
        })),
      },
      // Mode merge (tanpa filter kind) tidak punya cursor - meta diabaikan.
      ...(result.nextCursor === undefined
        ? {}
        : {
            meta: {
              limit: query.limit,
              next_cursor: result.nextCursor,
              has_more: result.nextCursor !== null,
            },
          }),
    });
  }
  async getMyProfile(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const profile = await this.deps.getMyProfile.execute(user.user_id);
    return c.json({
      success: true as const,
      data: toMyProfileWire(profile),
    });
  }

  async getUsernameHistory(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const items = await this.deps.updateMyProfile.listUsernameHistory(user.user_id);
    return c.json({
      success: true as const,
      data: {
        items: items.map((item) => ({
          old_username: item.oldUsername,
          new_username: item.newUsername,
          changed_at: item.changedAt.toISOString(),
          hold_until: item.holdUntil.toISOString(),
          can_reclaim: item.canReclaim,
        })),
      },
    });
  }

  async suggestMention(c: Context, q: string) {
    if (q.length < 2) {
      throw new BadRequestError('VALIDATION_ERROR', 'Query pencarian wajib minimal 2 karakter');
    }
    const viewerId =
      (c as Context<{ Variables: AppVariables }>).get('user')?.user_id ?? null;
    const items = await this.deps.suggestMention.execute(q, viewerId);
    return c.json({
      success: true as const,
      data: {
        items: items.map((item) => ({
          id: item.id,
          username: item.username,
          display_name: item.displayName,
          avatar_url: item.avatarUrl ?? null,
        })),
      },
    });
  }

  /** Internal method untuk routes cache - return raw items. */
  async suggestMentionInternal(
    q: string,
    viewerId?: string | null,
  ): Promise<MentionUserRow[]> {
    return this.deps.suggestMention.execute(q, viewerId);
  }

  async checkUsernameAvailability(c: Context, username: string) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const result = await this.deps.updateMyProfile.checkUsernameAvailability(
      user.user_id,
      username,
    );
    return c.json({
      success: true as const,
      data: {
        username: result.username,
        status: result.status,
      },
    });
  }

  async updateMyProfile(c: Context, body: UpdateMyProfileBody) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const profile = await this.deps.updateMyProfile.execute(user.user_id, {
      username: body.username,
      displayName: body.display_name,
      bio: body.bio,
      speakerStatus: body.speaker_status,
      regionId: body.region_id,
      villageId: body.village_id,
      hasReadContributionGuide: body.has_read_contribution_guide,
      notifyStreakReminder: body.notify_streak_reminder,
      notifyLevelUp: body.notify_level_up,
      displayedRoleBadge: body.displayed_role_badge,
    });
    return c.json({
      success: true as const,
      data: toMyProfileWire(profile),
    });
  }

  async uploadAvatar(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');

    const contentLength = Number(c.req.header('content-length') ?? 0);
    if (contentLength > MAX_IMAGE_BYTES + 1024 * 1024) {
      throw new BadRequestError('IMAGE_TOO_LARGE', 'File gambar terlalu besar (maks 5 MB)', [
        { field: 'file', message: 'Ukuran maksimal 5 MB' },
      ]);
    }

    const body = await c.req.parseBody({ all: true });
    const filePart = body['file'];
    if (!filePart || typeof filePart === 'string') {
      throw new BadRequestError('VALIDATION_ERROR', 'File gambar wajib diunggah', [
        { field: 'file', message: 'Field multipart `file` wajib berisi file' },
      ]);
    }

    const rawVisibility = body['visibility'];
    let visibility: 'public' | 'owner_only' = 'public';
    if (rawVisibility !== undefined) {
      const visStr = Array.isArray(rawVisibility) ? rawVisibility[0] : rawVisibility;
      if (visStr !== 'public' && visStr !== 'owner_only') {
        throw new BadRequestError('VALIDATION_ERROR', 'Nilai visibilitas tidak valid', [
          { field: 'visibility', message: 'Harus `public` atau `owner_only`' },
        ]);
      }
      visibility = visStr;
    }

    const file = filePart as File;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await this.deps.uploadAvatar.execute(user.user_id, {
      bytes,
      mimeType: file.type || null,
      filename: file.name || null,
      visibility,
    });

    return c.json(
      {
        success: true as const,
        data: { avatar_url: result.avatarUrl },
      },
      200,
    );
  }

  async deleteAvatar(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    await this.deps.deleteAvatar.execute(user.user_id);
    return c.body(null, 204);
  }
}
