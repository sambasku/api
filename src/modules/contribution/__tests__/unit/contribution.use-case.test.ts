import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ReviewContributionUseCase } from '../../application/use-cases/review-contribution.use-case';
import {
  deleteStagingWordImage,
  promoteWordImageFromStaging,
} from '../../application/utils/promote-word-image-staging';
import { approveContributionSchema } from '../../presentation/v1/validators/contribution.validator';
import { CorrectContributionUseCase } from '../../application/use-cases/correct-contribution.use-case';
import { ListContributionsUseCase } from '../../application/use-cases/list-contributions.use-case';
import { GetContributionDetailUseCase } from '../../application/use-cases/get-contribution-detail.use-case';
import { ListMyContributionsUseCase } from '../../application/use-cases/list-my-contributions.use-case';
import { GetMyContributionDetailUseCase } from '../../application/use-cases/get-my-contribution-detail.use-case';
import type { ContributionRepository } from '../../domain/repositories/contribution.repository';
import type { WordRepository } from '@/modules/word/domain/repositories/word.repository';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { Contribution } from '../../domain/entities/contribution.entity';
import { RecordInboxNotificationUseCase } from '@/modules/notification/application/use-cases/record-inbox-notification.use-case';
import { ReviewPushCooldownGate } from '@/modules/notification/application/use-cases/review-push-cooldown-gate';
import { NotifyUserUseCase } from '@/modules/device/application/use-cases/notify-user.use-case';
import type { WordImageMedia } from '@/modules/word/domain/repositories/word.repository';
import {
  REVIEW_APPROVE_PUSH_COOLDOWN_MINUTES_KEY,
  REVIEW_REJECT_PUSH_COOLDOWN_MINUTES_KEY,
} from '@/modules/legal/domain/entities/app-setting.entity';

vi.mock('../../application/utils/promote-word-image-staging', () => ({
  promoteWordImageFromStaging: vi.fn().mockResolvedValue({
    url: 'https://cdn.jsdelivr.net/gh/sambasku/images/assets/words/a.jpg',
    provider: 'github',
    providerFileId: 'assets/words/a.jpg',
    sha: 'abc',
  }),
  deleteStagingWordImage: vi.fn().mockResolvedValue(undefined),
}));

const ACTOR = { userId: '01ADMINULID00000000000000', requestId: 'req-1' };

function makeContribution(overrides: Partial<Contribution> = {}): Contribution {
  return {
    id: '01CONTRIBULID0000000000000',
    userId: '01CONTRIBUTORULID0000000000',
    contributorUsername: 'kontributor',
    contributorDisplayName: 'kontributor',
    entityType: 'word',
    entityId: '01WORDULID000000000000000',
    action: 'create',
    status: 'pending',
    description: null,
    createdAt: new Date(),
    searchMissId: null,
    searchMissTerm: null,
    searchMissDirection: null,
    wordLemma: 'makatn',
    reopenedBy: null,
    ...overrides,
  };
}

function makeDeps() {
  const contributionRepo = {
    list: vi.fn(),
    findById: vi.fn().mockResolvedValue(makeContribution()),
    findReview: vi.fn().mockResolvedValue(null),
    listReviews: vi.fn().mockResolvedValue([]),
    findChildWithParent: vi.fn(),
    reopen: vi.fn(),
    review: vi.fn().mockImplementation(({ decision }: { decision: string }) => ({
      contributionId: '01CONTRIBULID0000000000000',
      entityType: 'word',
      entityId: '01WORDULID000000000000000',
      status: decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'corrected',
      contributorUserId: '01CONTRIBUTORULID0000000000',
    })),
    applyChildCorrection: vi.fn().mockResolvedValue(undefined),
    withPendingLock: vi.fn(async (_id: string, work: (tx: unknown) => Promise<unknown>) => work('lock')),
  } as unknown as ContributionRepository;
  const wordRepo = {
    findDetailById: vi.fn().mockResolvedValue({ id: '01WORDULID000000000000000', lemma: 'makatn', status: 'pending_review', isVerified: false }),
    findAuditSnapshotById: vi.fn().mockResolvedValue({ lemma: 'makatn', status: 'pending_review', isVerified: false }),
    updateWithRelations: vi.fn().mockResolvedValue({ id: '01WORDULID000000000000000' }),
    findMissingReferences: vi.fn().mockResolvedValue({
      languageId: false, dialectId: false, languages: [], wordClasses: [], categories: [], words: [], dialects: [],
      inlineWordClasses: [], inlineLanguages: [], inlineCategories: [], inlineDialects: [],
    }),
  } as unknown as WordRepository;
  const auditRepo = { record: vi.fn().mockResolvedValue(undefined), list: vi.fn() };
  return { contributionRepo, wordRepo, auditRepo };
}

function makeReviewDeps() {
  const { contributionRepo, wordRepo, auditRepo } = makeDeps();
  Object.assign(wordRepo, {
    listWordImages: vi.fn().mockResolvedValue([]),
    listStagingWordImages: vi.fn().mockResolvedValue([]),
    findWordImageById: vi.fn().mockResolvedValue(null),
    findExampleById: vi.fn().mockResolvedValue(null),
    applyPromotedWordImage: vi.fn().mockResolvedValue(undefined),
    softDeleteWordImages: vi.fn().mockResolvedValue(undefined),
  });
  const publicImageStorage = { providerName: 'github', upload: vi.fn(), delete: vi.fn() };
  const imageStorage = {
    providerName: 'imagekit',
    createUploadCredentials: vi.fn(),
    deleteFile: vi.fn(),
    fetchAuthenticatedFile: vi.fn(),
  };
  return { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage };
}

function stagingImage(id: string): WordImageMedia {
  return {
    id,
    wordId: '01WORDULID000000000000000',
    provider: 'imagekit',
    providerFileId: `file-${id}`,
    sha: null,
    url: `https://ik.imagekit.io/${id}.jpg`,
    altText: null,
    isPrimary: false,
    contentWarnings: [],
    status: 'published',
    isVerified: false,
    isCorrected: false,
    sourceType: null,
    sourceReference: null,
  };
}

describe('ReviewContributionUseCase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('approve → panggil review + audit action approve', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const sync = { closeLive: vi.fn(), closeMerged: vi.fn(), reopenUnverified: vi.fn() };
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser as never,
      inbox as never,
      undefined,
      undefined,
      undefined,
      undefined,
      sync as never,
    );
    const outcome = await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
      requestId: 'req-1',
    });
    expect(outcome.status).toBe('approved');
    expect(contributionRepo.review).toHaveBeenCalledWith(
      expect.objectContaining({ decision: 'approve', reviewerId: ACTOR.userId, comment: null }),
    );
    expect(auditRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'approve', entityType: 'word', requestId: 'req-1' }),
    );
    expect(sync.closeLive).toHaveBeenCalledWith('01WORDULID000000000000000', ACTOR.userId);
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: '01CONTRIBUTORULID0000000000',
        title: 'Kontribusi disetujui',
        actorId: ACTOR.userId,
        data: expect.objectContaining({ type: 'contribution_approved' }),
      }),
    );
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: '01CONTRIBUTORULID0000000000',
        type: 'contribution_approved',
        targetKind: 'contribution',
        targetId: '01CONTRIBULID0000000000000',
        actorId: ACTOR.userId,
      }),
    );
  });

  it('approve kontribusi sendiri → tidak tulis inbox dan tidak kirim push', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const selfId = ACTOR.userId;
    (contributionRepo.review as ReturnType<typeof vi.fn>).mockResolvedValue({
      contributionId: '01CONTRIBULID0000000000000',
      entityType: 'word',
      entityId: '01WORDULID000000000000000',
      status: 'approved',
      contributorUserId: selfId,
    });
    const notificationRepo = {
      create: vi.fn().mockResolvedValue(undefined),
      createMany: vi.fn(),
      upsertUnread: vi.fn(),
      listByUser: vi.fn(),
      countUnread: vi.fn(),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    };
    const push = {
      isConfigured: true,
      send: vi.fn(),
      sendToTopic: vi.fn(),
      sendBadgeSync: vi.fn(),
    };
    const deviceRepo = { listActiveFcmTokensByUserId: vi.fn().mockResolvedValue(['tok']) };
    const inbox = new RecordInboxNotificationUseCase(notificationRepo as never);
    const notifyUser = new NotifyUserUseCase(deviceRepo as never, push as never);
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser,
      inbox,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: selfId,
    });
    expect(notificationRepo.create).not.toHaveBeenCalled();
    expect(push.send).not.toHaveBeenCalled();
    expect(deviceRepo.listActiveFcmTokensByUserId).not.toHaveBeenCalled();
  });

  it('reject → tulis inbox dan kirim push notifikasi', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser as never,
      inbox as never,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'reject',
      comment: 'kurang lengkap',
      actorId: ACTOR.userId,
    });
    expect(notifyUser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: '01CONTRIBUTORULID0000000000',
        title: 'Kontribusi ditolak',
        body: 'Usulanmu ditolak. Buka Kontribusi Saya untuk lihat alasannya.',
        actorId: ACTOR.userId,
        data: expect.objectContaining({
          type: 'contribution_rejected',
          target_kind: 'contribution',
          target_id: '01CONTRIBULID0000000000000',
        }),
      }),
    );
    expect(inbox.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'contribution_rejected',
        targetKind: 'contribution',
        actorId: ACTOR.userId,
      }),
    );
  });

  function makePushCooldownGate(opts: {
    approveMinutes?: string;
    rejectMinutes?: string;
    lastApproveAt?: Date | null;
    lastRejectAt?: Date | null;
  }) {
    const settings = new Map<string, string>([
      [REVIEW_APPROVE_PUSH_COOLDOWN_MINUTES_KEY, opts.approveMinutes ?? '360'],
      [REVIEW_REJECT_PUSH_COOLDOWN_MINUTES_KEY, opts.rejectMinutes ?? '360'],
    ]);
    const settingsRepo = {
      getValue: vi.fn(async (key: string) => settings.get(key) ?? null),
    };
    const store = new Map<string, Date>();
    if (opts.lastApproveAt) store.set('contribution_approved', opts.lastApproveAt);
    if (opts.lastRejectAt) store.set('contribution_rejected', opts.lastRejectAt);
    const cooldownRepo = {
      get: vi.fn(async (_userId: string, channel: string) => {
        const at = store.get(channel);
        if (!at) return null;
        return { userId: _userId, channel, lastPushAt: at };
      }),
      touch: vi.fn(async (_userId: string, channel: string, at: Date = new Date()) => {
        store.set(channel, at);
      }),
    };
    const gate = new ReviewPushCooldownGate(settingsRepo as never, cooldownRepo as never);
    return { gate, settingsRepo, cooldownRepo, store };
  }

  it('approve pertama → push + touch cooldown', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const { gate, cooldownRepo } = makePushCooldownGate({});
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser as never,
      inbox as never,
      gate,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    expect(notifyUser.execute).toHaveBeenCalledOnce();
    expect(cooldownRepo.touch).toHaveBeenCalledWith(
      '01CONTRIBUTORULID0000000000',
      'contribution_approved',
    );
    expect(inbox.execute).toHaveBeenCalledOnce();
  });

  it('approve kedua dalam cooldown → inbox ya, push tidak', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const { gate, cooldownRepo } = makePushCooldownGate({
      lastApproveAt: new Date(Date.now() - 5 * 60_000),
    });
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser as never,
      inbox as never,
      gate,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    expect(inbox.execute).toHaveBeenCalledOnce();
    expect(notifyUser.execute).not.toHaveBeenCalled();
    expect(cooldownRepo.touch).not.toHaveBeenCalled();
  });

  it('approve setelah cooldown lewat → push lagi', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const { gate, cooldownRepo } = makePushCooldownGate({
      lastApproveAt: new Date(Date.now() - 361 * 60_000),
    });
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser as never,
      inbox as never,
      gate,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    expect(notifyUser.execute).toHaveBeenCalledOnce();
    expect(cooldownRepo.touch).toHaveBeenCalledOnce();
  });

  it('reject punya jendela terpisah dari approve', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const { gate, cooldownRepo } = makePushCooldownGate({
      lastApproveAt: new Date(Date.now() - 5 * 60_000),
    });
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser as never,
      inbox as never,
      gate,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'reject',
      comment: 'kurang lengkap',
      actorId: ACTOR.userId,
    });
    expect(notifyUser.execute).toHaveBeenCalledOnce();
    expect(cooldownRepo.touch).toHaveBeenCalledWith(
      '01CONTRIBUTORULID0000000000',
      'contribution_rejected',
    );
  });

  it('cooldown 0 → selalu push', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyUser = { execute: vi.fn().mockResolvedValue(undefined) };
    const inbox = { execute: vi.fn().mockResolvedValue(undefined) };
    const { gate } = makePushCooldownGate({
      approveMinutes: '0',
      lastApproveAt: new Date(),
    });
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      notifyUser as never,
      inbox as never,
      gate,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    expect(notifyUser.execute).toHaveBeenCalledTimes(2);
  });

  it('reject tanpa comment → VALIDATION_ERROR field comment (domain rule)', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await expect(
      useCase.execute({ contributionId: '01CONTRIBULID0000000000000', decision: 'reject', comment: '', actorId: ACTOR.userId }),
    ).rejects.toMatchObject({
      errorCode: 'VALIDATION_ERROR',
      details: [{ field: 'comment', message: expect.stringContaining('wajib') }],
    });
    expect(contributionRepo.review).not.toHaveBeenCalled();
  });

  it('approve kata: foto ditahan tidak dipromosikan, sisanya tetap', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const keep = stagingImage('01IMGKEEP00000000000000000');
    const drop = stagingImage('01IMGREJ000000000000000000');
    (wordRepo.listWordImages as ReturnType<typeof vi.fn>).mockResolvedValue([keep, drop]);
    (wordRepo.listStagingWordImages as ReturnType<typeof vi.fn>).mockResolvedValue([keep, drop]);
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
      imageDecisions: [
        { imageId: keep.id, decision: 'approve' },
        { imageId: drop.id, decision: 'reject' },
      ],
    });
    expect(promoteWordImageFromStaging).toHaveBeenCalledTimes(1);
    expect(promoteWordImageFromStaging).toHaveBeenCalledWith(
      expect.objectContaining({ id: keep.id }),
      publicImageStorage,
      expect.objectContaining({ bytes: undefined }),
    );
    expect(wordRepo.applyPromotedWordImage).toHaveBeenCalledTimes(1);
    expect(deleteStagingWordImage).toHaveBeenCalledWith(
      expect.objectContaining({ id: drop.id }),
      imageStorage,
    );
    expect(contributionRepo.review).toHaveBeenCalledWith(
      expect.objectContaining({ rejectedImageIds: [drop.id] }),
    );
    expect(wordRepo.softDeleteWordImages).toHaveBeenCalledWith([drop.id]);
  });

  it('approve kata dengan bytes sensor → promote tanpa unduh staging', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const keep = stagingImage('01IMGKEEP00000000000000000');
    (wordRepo.listWordImages as ReturnType<typeof vi.fn>).mockResolvedValue([keep]);
    (wordRepo.listStagingWordImages as ReturnType<typeof vi.fn>).mockResolvedValue([keep]);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
      censoredFiles: { [keep.id]: { bytes: jpeg, mimeType: 'image/jpeg' } },
    });
    expect(promoteWordImageFromStaging).toHaveBeenCalledWith(
      expect.objectContaining({ id: keep.id }),
      publicImageStorage,
      expect.objectContaining({ bytes: jpeg, mimeType: 'image/jpeg' }),
    );
  });

  it('approve tanpa image_decisions tetap mempromosikan semua staging', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const keep = stagingImage('01IMGKEEP00000000000000000');
    const also = stagingImage('01IMGALSO00000000000000000');
    (wordRepo.listStagingWordImages as ReturnType<typeof vi.fn>).mockResolvedValue([keep, also]);
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    expect(promoteWordImageFromStaging).toHaveBeenCalledTimes(2);
    expect(contributionRepo.review).toHaveBeenCalledWith(
      expect.not.objectContaining({ rejectedImageIds: expect.anything() }),
    );
  });

  it('reject kata menghapus semua staging dan mengabaikan keputusan foto', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const keep = stagingImage('01IMGKEEP00000000000000000');
    (wordRepo.listStagingWordImages as ReturnType<typeof vi.fn>).mockResolvedValue([keep]);
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'reject',
      comment: 'bukan kosakata',
      actorId: ACTOR.userId,
      imageDecisions: [{ imageId: '01FOREIGNIMAGE000000000000', decision: 'reject' }],
    });
    expect(wordRepo.listWordImages).not.toHaveBeenCalled();
    expect(promoteWordImageFromStaging).not.toHaveBeenCalled();
    expect(deleteStagingWordImage).toHaveBeenCalledWith(
      expect.objectContaining({ id: keep.id }),
      imageStorage,
    );
    expect(contributionRepo.review).toHaveBeenCalledWith(
      expect.not.objectContaining({ rejectedImageIds: expect.anything() }),
    );
  });

  it('image_id asing atau dobel → VALIDATION_ERROR', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const keep = stagingImage('01IMGKEEP00000000000000000');
    (wordRepo.listWordImages as ReturnType<typeof vi.fn>).mockResolvedValue([keep]);
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await expect(
      useCase.execute({
        contributionId: '01CONTRIBULID0000000000000',
        decision: 'approve',
        comment: null,
        actorId: ACTOR.userId,
        imageDecisions: [{ imageId: '01FOREIGNIMAGE000000000000', decision: 'reject' }],
      }),
    ).rejects.toMatchObject({
      errorCode: 'VALIDATION_ERROR',
      details: [{ field: 'image_decisions.0.image_id' }],
    });
    await expect(
      useCase.execute({
        contributionId: '01CONTRIBULID0000000000000',
        decision: 'approve',
        comment: null,
        actorId: ACTOR.userId,
        imageDecisions: [
          { imageId: keep.id, decision: 'approve' },
          { imageId: keep.id, decision: 'reject' },
        ],
      }),
    ).rejects.toMatchObject({ errorCode: 'VALIDATION_ERROR' });
    expect(contributionRepo.review).not.toHaveBeenCalled();
  });

  it('image_decisions pada antrean bukan kata → VALIDATION_ERROR', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    (contributionRepo.findById as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeContribution({ entityType: 'word_image', entityId: '01IMGKEEP00000000000000000' }),
    );
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await expect(
      useCase.execute({
        contributionId: '01CONTRIBULID0000000000000',
        decision: 'approve',
        comment: null,
        actorId: ACTOR.userId,
        imageDecisions: [{ imageId: '01IMGKEEP00000000000000000', decision: 'reject' }],
      }),
    ).rejects.toMatchObject({
      errorCode: 'VALIDATION_ERROR',
      details: [{ field: 'image_decisions' }],
    });
    expect(contributionRepo.review).not.toHaveBeenCalled();
  });

  it('schema menolak image_id dobel', () => {
    const parsed = approveContributionSchema.safeParse({
      image_decisions: [
        { image_id: '01IMGKEEP00000000000000000', decision: 'approve' },
        { image_id: '01IMGKEEP00000000000000000', decision: 'reject' },
      ],
    });
    expect(parsed.success).toBe(false);
  });

  it('404/409 diteruskan dari repository (dicek di dalam transaksi)', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    contributionRepo.review = vi.fn().mockRejectedValue(
      Object.assign(new Error('sudah'), { errorCode: 'CONTRIBUTION_ALREADY_REVIEWED', statusCode: 409 }),
    );
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
    );
    await expect(
      useCase.execute({ contributionId: '01CONTRIBULID0000000000000', decision: 'approve', comment: null, actorId: ACTOR.userId }),
    ).rejects.toMatchObject({ errorCode: 'CONTRIBUTION_ALREADY_REVIEWED' });
  });

  it('#133 approve word_audio → notif pemilik kata, contoh tidak', async () => {
    const { contributionRepo, wordRepo, auditRepo, publicImageStorage, imageStorage } = makeReviewDeps();
    const notifyOwner = { execute: vi.fn().mockResolvedValue(undefined) };
    const useCase = new ReviewContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
      wordRepo,
      publicImageStorage as never,
      imageStorage as never,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      notifyOwner as never,
    );

    contributionRepo.review = vi.fn().mockResolvedValue({
      contributionId: '01CONTRIBULID0000000000000',
      entityType: 'word_audio',
      entityId: '01AUDIOULID00000000000000',
      status: 'approved',
      contributorUserId: '01CONTRIBUTORULID0000000000',
    });
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    expect(notifyOwner.execute).toHaveBeenCalledWith({
      entityType: 'word_audio',
      entityId: '01AUDIOULID00000000000000',
      actorId: '01CONTRIBUTORULID0000000000',
    });

    notifyOwner.execute.mockClear();
    contributionRepo.review = vi.fn().mockResolvedValue({
      contributionId: '01CONTRIBULID0000000000000',
      entityType: 'example',
      entityId: '01EXAMPLULID0000000000000',
      status: 'approved',
      contributorUserId: '01CONTRIBUTORULID0000000000',
    });
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      decision: 'approve',
      comment: null,
      actorId: ACTOR.userId,
    });
    expect(notifyOwner.execute).not.toHaveBeenCalled();
  });
});

describe('CorrectContributionUseCase', () => {
  const wordDto = {
    languageId: '01LANGLANGUAGESMB0000000',
    lemma: 'kalintiak',
    wordType: 'word' as const,
    usageLabels: [],
    meanings: [
      {
        wordClassId: '01WORDCLASSESESNOMINA000000',
        definition: 'definisi',
        orderIndex: 1,
        translations: [{ languageId: '01LANGUAGESINDONESIA00000', translationText: 'terjemahan', translationType: 'direct' }],
      },
    ],
    categoryIds: [],
    relatedWords: [],
    status: 'published' as const,
  };

  it('entity word + publish → updateWithRelations published+verified+corrected, review correct + audit old/new', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    const useCase = new CorrectContributionUseCase(contributionRepo, wordRepo, auditRepo as unknown as AuditLogRepository);
    const outcome = await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      requestId: 'req-1',
      comment: 'perbaiki definisi',
      publish: true,
      input: { word: wordDto },
    });
    expect(outcome.status).toBe('corrected');
    expect(wordRepo.updateWithRelations).toHaveBeenCalledWith(
      '01WORDULID000000000000000',
      expect.objectContaining({ status: 'published', isVerified: true, isCorrected: true }),
      ACTOR.userId,
      'lock',
      { recordContribution: false },
    );
    expect(contributionRepo.review).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: 'correct',
        alreadyClaimed: true,
        wordAlreadyLive: true,
      }),
      'lock',
    );
    expect(contributionRepo.applyChildCorrection).not.toHaveBeenCalled();
    expect(auditRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'correct',
        oldData: expect.objectContaining({ lemma: 'makatn' }),
        newData: expect.objectContaining({ status: 'published', is_verified: true, is_corrected: true }),
      }),
    );
  });

  it('entity word + publish=false → koreksi saja: pending_review, TANPA review, kontribusi tetap pending', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    const useCase = new CorrectContributionUseCase(contributionRepo, wordRepo, auditRepo as unknown as AuditLogRepository);
    const outcome = await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      requestId: 'req-1',
      comment: 'perbaiki ejaan dulu',
      publish: false,
      input: { word: wordDto },
    });
    expect(outcome.status).toBe('pending');
    expect(wordRepo.updateWithRelations).toHaveBeenCalledWith(
      '01WORDULID000000000000000',
      expect.objectContaining({ status: 'pending_review', isVerified: false, isCorrected: true }),
      ACTOR.userId,
      'lock',
      { recordContribution: false },
    );
    expect(contributionRepo.review).not.toHaveBeenCalled();
    expect(contributionRepo.applyChildCorrection).not.toHaveBeenCalled();
    expect(auditRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'correct',
        newData: expect.objectContaining({ status: 'pending', is_verified: false, published: false }),
      }),
    );
  });

  it('entity word + publish → sync closeLive tutup sibling ghost pending', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    const sync = { closeLive: vi.fn(), closeMerged: vi.fn(), reopenUnverified: vi.fn() };
    const useCase = new CorrectContributionUseCase(
      contributionRepo,
      wordRepo,
      auditRepo as unknown as AuditLogRepository,
      undefined,
      sync as never,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      comment: null,
      publish: true,
      input: { word: wordDto },
    });
    expect(sync.closeLive).toHaveBeenCalledWith('01WORDULID000000000000000', ACTOR.userId);
    expect(sync.closeMerged).not.toHaveBeenCalled();
  });

  it('entity example + publish=false → applyChildCorrection, TANPA review, kontribusi tetap pending', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ entityType: 'example' }));
    const useCase = new CorrectContributionUseCase(contributionRepo, wordRepo, auditRepo as unknown as AuditLogRepository);
    const outcome = await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      comment: null,
      publish: false,
      input: { example: { sourceSentence: 'x', targetSentence: null, sourceType: null, notes: null } },
    });
    expect(outcome.status).toBe('pending');
    expect(contributionRepo.applyChildCorrection).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'example', entityId: '01WORDULID000000000000000' }),
    );
    expect(contributionRepo.review).not.toHaveBeenCalled();
  });

  it('entity meaning + publish=false → applyChildCorrection dengan meaning patch', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ entityType: 'meaning' }));
    contributionRepo.findChildWithParent = vi.fn().mockResolvedValue({
      id: '01WORDULID000000000000000',
      wordId: '01WORDPARENT00000000000000',
      wordLemma: 'idong',
      data: { definition: 'mata' },
      status: 'pending_review',
      isVerified: false,
      isCorrected: false,
    });
    const useCase = new CorrectContributionUseCase(contributionRepo, wordRepo, auditRepo as unknown as AuditLogRepository);
    const meaningPatch = {
      wordClassId: '01WORDCLASSESESNOMINA000000',
      definition: 'mata',
      translations: [{ languageId: '01LANGUAGESINDONESIA00000', translationText: 'mata', translationType: 'direct' }],
    };
    const outcome = await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      comment: null,
      publish: false,
      input: { meaning: meaningPatch },
    });
    expect(outcome.status).toBe('pending');
    expect(contributionRepo.applyChildCorrection).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'meaning', meaning: meaningPatch }),
    );
    expect(contributionRepo.review).not.toHaveBeenCalled();
  });

  it('entity meaning + publish=true → review correct dengan childPatch.meaning', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ entityType: 'meaning' }));
    const useCase = new CorrectContributionUseCase(contributionRepo, wordRepo, auditRepo as unknown as AuditLogRepository);
    const outcome = await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      comment: null,
      publish: true,
      input: {
        meaning: {
          wordClassId: null,
          definition: 'mata',
          translations: [{ languageId: '01LANGUAGESINDONESIA00000', translationText: 'mata', translationType: 'direct' }],
        },
      },
    });
    expect(outcome.status).toBe('corrected');
    expect(contributionRepo.review).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: 'correct',
        childPatch: expect.objectContaining({ meaning: expect.objectContaining({ definition: 'mata' }) }),
      }),
    );
    expect(contributionRepo.applyChildCorrection).not.toHaveBeenCalled();
  });

  it('entity_type body tidak cocok → VALIDATION_ERROR', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    const useCase = new CorrectContributionUseCase(contributionRepo, wordRepo, auditRepo as unknown as AuditLogRepository);
    await expect(
      useCase.execute({
        contributionId: '01CONTRIBULID0000000000000',
        actorId: ACTOR.userId,
        comment: null,
        publish: true,
        input: { example: { sourceSentence: 'x', targetSentence: null, sourceType: null, notes: null } },
      }),
    ).rejects.toMatchObject({
      errorCode: 'VALIDATION_ERROR',
      details: [{ field: 'entity_type', message: expect.stringContaining('word') }],
    });
  });

  it('sudah ada keputusan → 409 CONTRIBUTION_ALREADY_REVIEWED', async () => {
    const { contributionRepo, wordRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ status: 'approved' }));
    const useCase = new CorrectContributionUseCase(contributionRepo, wordRepo, auditRepo as unknown as AuditLogRepository);
    await expect(
      useCase.execute({ contributionId: '01CONTRIBULID0000000000000', actorId: ACTOR.userId, comment: null, publish: true, input: { word: wordDto } }),
    ).rejects.toMatchObject({ errorCode: 'CONTRIBUTION_ALREADY_REVIEWED', statusCode: 409 });
  });
});

describe('ListContributionsUseCase / GetContributionDetailUseCase', () => {
  it('list → passthrough filter ke repository', async () => {
    const { contributionRepo } = makeDeps();
    contributionRepo.list = vi.fn().mockResolvedValue({ items: [makeContribution()], nextCursor: null, hasMore: false });
    const useCase = new ListContributionsUseCase(contributionRepo);
    const page = await useCase.execute({ status: 'pending', limit: 20 });
    expect(contributionRepo.list).toHaveBeenCalledWith({ status: 'pending', limit: 20 });
    expect(page.items).toHaveLength(1);
  });

  it('detail word → entity dibaca via WordRepository (includeAllStatuses)', async () => {
    const { contributionRepo, wordRepo } = makeDeps();
    const useCase = new GetContributionDetailUseCase(contributionRepo, wordRepo);
    const detail = await useCase.execute('01CONTRIBULID0000000000000');
    expect(wordRepo.findDetailById).toHaveBeenCalledWith('01WORDULID000000000000000', {
      includeAllStatuses: true,
      includeDeleted: true,
    });
    expect(detail.entity).toMatchObject({ lemma: 'makatn' });
    expect(detail.review).toBeNull();
    expect(detail.priorReviews).toEqual([]);
  });

  it('lemma baru tanpa makna sendiri memuat makna kata yang sudah tertaut', async () => {
    const { contributionRepo, wordRepo } = makeDeps();
    wordRepo.findDetailById = vi.fn().mockResolvedValue({
      id: '01WORDULID000000000000000',
      lemma: 'gelik',
      status: 'pending_review',
      isVerified: false,
      meanings: [],
    });
    const linked = {
      id: '01MEANINGULID0000000000000',
      definition: 'nama desa',
      sourceLemma: 'kampung',
      translations: [{ languageId: 'id', translationText: 'desa', translationType: 'direct' }],
    };
    wordRepo.findLinkedMeanings = vi.fn().mockResolvedValue([linked]);
    const useCase = new GetContributionDetailUseCase(contributionRepo, wordRepo);
    const detail = await useCase.execute('01CONTRIBULID0000000000000');
    expect(wordRepo.findLinkedMeanings).toHaveBeenCalledWith('01WORDULID000000000000000');
    expect(detail.entity).toMatchObject({ lemma: 'gelik', meanings: [linked] });
  });

  it('detail pending dengan history → review null, prior_reviews terisi', async () => {
    const { contributionRepo, wordRepo } = makeDeps();
    const prior = {
      reviewerId: ACTOR.userId,
      status: 'approved' as const,
      comment: null,
      createdAt: new Date(),
    };
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ status: 'pending', reopenedBy: ACTOR.userId }));
    contributionRepo.listReviews = vi.fn().mockResolvedValue([prior]);
    const useCase = new GetContributionDetailUseCase(contributionRepo, wordRepo);
    const detail = await useCase.execute('01CONTRIBULID0000000000000');
    expect(detail.review).toBeNull();
    expect(detail.priorReviews).toEqual([prior]);
  });

  it('detail approved → review = latest prior', async () => {
    const { contributionRepo, wordRepo } = makeDeps();
    const prior = {
      reviewerId: ACTOR.userId,
      status: 'approved' as const,
      comment: 'ok',
      createdAt: new Date(),
    };
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ status: 'approved' }));
    contributionRepo.listReviews = vi.fn().mockResolvedValue([prior]);
    const useCase = new GetContributionDetailUseCase(contributionRepo, wordRepo);
    const detail = await useCase.execute('01CONTRIBULID0000000000000');
    expect(detail.review).toEqual(prior);
  });

  it('detail tidak ditemukan → 404 CONTRIBUTION_NOT_FOUND', async () => {
    const { contributionRepo, wordRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(null);
    const useCase = new GetContributionDetailUseCase(contributionRepo, wordRepo);
    await expect(useCase.execute('01CONTRIBULID0000000000000')).rejects.toMatchObject({
      errorCode: 'CONTRIBUTION_NOT_FOUND',
      statusCode: 404,
    });
  });
});

describe('ReopenContributionUseCase', () => {
  it('reopen oleh reviewer keputusan → repo.reopen + audit', async () => {
    const { contributionRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ status: 'approved' }));
    contributionRepo.findReview = vi.fn().mockResolvedValue({
      reviewerId: ACTOR.userId,
      status: 'approved',
      comment: null,
      createdAt: new Date(),
    });
    contributionRepo.reopen = vi.fn().mockResolvedValue({
      contributionId: '01CONTRIBULID0000000000000',
      entityType: 'word',
      entityId: '01WORDULID000000000000000',
      status: 'pending',
      reopenedBy: ACTOR.userId,
    });
    const { ReopenContributionUseCase } = await import(
      '../../application/use-cases/reopen-contribution.use-case'
    );
    const useCase = new ReopenContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
    );
    const outcome = await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      actorRole: 'reviewer',
      requestId: ACTOR.requestId,
    });
    expect(outcome.status).toBe('pending');
    expect(contributionRepo.reopen).toHaveBeenCalledWith({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
    });
    expect(auditRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'reopen', userId: ACTOR.userId }),
    );
  });

  it('reopen oleh reviewer lain → 403 CONTRIBUTION_REOPEN_FORBIDDEN', async () => {
    const { contributionRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ status: 'rejected' }));
    contributionRepo.findReview = vi.fn().mockResolvedValue({
      reviewerId: '01OTHERREVIEWER00000000000',
      status: 'rejected',
      comment: 'x',
      createdAt: new Date(),
    });
    const { ReopenContributionUseCase } = await import(
      '../../application/use-cases/reopen-contribution.use-case'
    );
    const useCase = new ReopenContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
    );
    await expect(
      useCase.execute({
        contributionId: '01CONTRIBULID0000000000000',
        actorId: ACTOR.userId,
        actorRole: 'reviewer',
      }),
    ).rejects.toMatchObject({ errorCode: 'CONTRIBUTION_REOPEN_FORBIDDEN', statusCode: 403 });
  });

  it('admin boleh reopen keputusan orang lain', async () => {
    const { contributionRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ status: 'approved' }));
    contributionRepo.findReview = vi.fn().mockResolvedValue({
      reviewerId: '01OTHERREVIEWER00000000000',
      status: 'approved',
      comment: null,
      createdAt: new Date(),
    });
    contributionRepo.reopen = vi.fn().mockResolvedValue({
      contributionId: '01CONTRIBULID0000000000000',
      entityType: 'word',
      entityId: '01WORDULID000000000000000',
      status: 'pending',
      reopenedBy: ACTOR.userId,
    });
    const { ReopenContributionUseCase } = await import(
      '../../application/use-cases/reopen-contribution.use-case'
    );
    const useCase = new ReopenContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
    );
    await useCase.execute({
      contributionId: '01CONTRIBULID0000000000000',
      actorId: ACTOR.userId,
      actorRole: 'admin',
    });
    expect(contributionRepo.reopen).toHaveBeenCalled();
  });

  it('masih pending → 409 CONTRIBUTION_NOT_REOPENABLE', async () => {
    const { contributionRepo, auditRepo } = makeDeps();
    contributionRepo.findById = vi.fn().mockResolvedValue(makeContribution({ status: 'pending' }));
    const { ReopenContributionUseCase } = await import(
      '../../application/use-cases/reopen-contribution.use-case'
    );
    const useCase = new ReopenContributionUseCase(
      contributionRepo,
      auditRepo as unknown as AuditLogRepository,
    );
    await expect(
      useCase.execute({
        contributionId: '01CONTRIBULID0000000000000',
        actorId: ACTOR.userId,
        actorRole: 'reviewer',
      }),
    ).rejects.toMatchObject({ errorCode: 'CONTRIBUTION_NOT_REOPENABLE', statusCode: 409 });
  });
});

describe('ListMyContributionsUseCase / GetMyContributionDetailUseCase', () => {
  const USER = '01CONTRIBUTORULID0000000000';

  it('merge kontribusi + usulan by id DESC, cursor dari item terakhir', async () => {
    const { contributionRepo } = makeDeps();
    contributionRepo.listMine = vi.fn().mockResolvedValue({
      items: [
        {
          id: '01B00000000000000000000000',
          kind: 'contribution',
          entityType: 'word',
          lemma: 'lama',
          status: 'pending',
          createdAt: new Date(),
          reviewComment: null,
          wordId: 'w1',
          action: 'create',
          reason: null,
          reasonCode: null,
          reviewedAt: null,
        },
      ],
      nextCursor: null,
      hasMore: false,
    });
    const suggestionRepo = {
      listMine: vi.fn().mockResolvedValue({
        items: [
          {
            id: '01C00000000000000000000000',
            wordId: 'w2',
            wordLemma: 'baru',
            status: 'pending',
            createdAt: new Date(),
            reviewComment: null,
            reason: 'typo',
            reasonCode: 'typo',
            reviewedAt: null,
          },
        ],
        nextCursor: null,
        hasMore: false,
      }),
    };
    const useCase = new ListMyContributionsUseCase(contributionRepo, suggestionRepo as never);
    const page = await useCase.execute({ userId: USER, limit: 20 });
    expect(page.items.map((i) => i.id)).toEqual([
      '01C00000000000000000000000',
      '01B00000000000000000000000',
    ]);
    expect(page.items[0]?.kind).toBe('suggestion');
    expect(page.hasMore).toBe(false);
  });

  it('detail suggestion milik orang lain → 404 SUGGESTION_NOT_FOUND', async () => {
    const { contributionRepo } = makeDeps();
    const suggestionRepo = {
      findById: vi.fn().mockResolvedValue({ id: 's1', userId: 'orang-lain' }),
    };
    const useCase = new GetMyContributionDetailUseCase(contributionRepo, suggestionRepo as never);
    await expect(useCase.execute(USER, 'suggestion', 's1')).rejects.toMatchObject({
      errorCode: 'SUGGESTION_NOT_FOUND',
      statusCode: 404,
    });
  });

  it('detail contribution milik sendiri', async () => {
    const { contributionRepo } = makeDeps();
    contributionRepo.findReview = vi.fn().mockResolvedValue({
      reviewerId: 'r1',
      status: 'rejected',
      comment: 'kurang akurat',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });
    const suggestionRepo = { findById: vi.fn() };
    const useCase = new GetMyContributionDetailUseCase(contributionRepo, suggestionRepo as never);
    const item = await useCase.execute(USER, 'contribution', '01CONTRIBULID0000000000000');
    expect(item).toMatchObject({
      kind: 'contribution',
      lemma: 'makatn',
      reviewComment: 'kurang akurat',
      wordId: '01WORDULID000000000000000',
    });
  });
});
