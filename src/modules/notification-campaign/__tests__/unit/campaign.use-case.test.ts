import { describe, expect, it, vi } from 'vitest';
import {
  CreateCampaignDraftUseCase,
  EstimateCampaignAudienceUseCase,
  ProcessCampaignDeliveryUseCase,
  SendCampaignUseCase,
} from '../../application/use-cases/campaign.use-cases';
import type { NotificationCampaignRepository } from '../../domain/repositories/notification-campaign.repository';
import {
  CAMPAIGN_FCM_TOPIC_IOS,
  type NotificationCampaign,
} from '../../domain/entities/campaign.entity';
import type { NotificationRepository } from '@/modules/notification/domain/repositories/notification.repository';
import type { DeviceTokenRepository } from '@/modules/device/domain/repositories/device-token.repository';
import type { PushSenderPort } from '@/modules/device/application/ports/push-sender.port';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';

function campaign(partial: Partial<NotificationCampaign> = {}): NotificationCampaign {
  return {
    id: '01CAMPAIGN0000000000000001',
    templateId: null,
    title: 'Hallo',
    body: 'Isi pengumuman',
    bodyType: 'plain',
    imageUrl: null,
    deepLinkKind: 'none',
    deepLinkValue: null,
    audienceType: 'selected',
    targetPlatform: 'all',
    status: 'draft',
    sendAt: null,
    targetedUsers: 1,
    pushSuccess: 0,
    pushFailed: 0,
    inboxWritten: 0,
    inboxCursor: null,
    topicSent: false,
    lastError: null,
    createdBy: '01USER00000000000000000001',
    createdAt: new Date(),
    updatedAt: null,
    ...partial,
  };
}

describe('CreateCampaignDraftUseCase', () => {
  it('rejects selected without user_ids', async () => {
    const repo = {
      findTemplateById: vi.fn(),
      createCampaign: vi.fn(),
    } as unknown as NotificationCampaignRepository;
    const uc = new CreateCampaignDraftUseCase(repo);
    await expect(
      uc.execute({
        title: 'A',
        body: 'B',
        audienceType: 'selected',
        userIds: [],
        createdBy: '01USER00000000000000000001',
      }),
    ).rejects.toMatchObject({ errorCode: 'VALIDATION_ERROR' });
  });

  it('creates draft and inserts recipients', async () => {
    const created = campaign();
    const repo = {
      findTemplateById: vi.fn(),
      createCampaign: vi.fn().mockResolvedValue(created),
      insertRecipients: vi.fn().mockResolvedValue(2),
      setTargetedUsers: vi.fn(),
      findCampaignById: vi.fn().mockResolvedValue({ ...created, targetedUsers: 2 }),
    } as unknown as NotificationCampaignRepository;
    const uc = new CreateCampaignDraftUseCase(repo);
    const result = await uc.execute({
      title: 'A',
      body: 'B',
      audienceType: 'selected',
      userIds: ['01USER00000000000000000002', '01USER00000000000000000003'],
      createdBy: '01USER00000000000000000001',
    });
    expect(repo.insertRecipients).toHaveBeenCalled();
    expect(result?.targetedUsers).toBe(2);
  });

  it('snapshots image_url from template when omitted', async () => {
    const created = campaign({
      imageUrl: 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/campaigns/x.webp',
    });
    const repo = {
      findTemplateById: vi.fn().mockResolvedValue({
        id: '01TEMPLATE0000000000000001',
        name: 'T',
        title: 'Dari template',
        body: 'Body template',
        bodyType: 'plain',
        imageUrl: 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/campaigns/x.webp',
        deepLinkKind: 'none',
        deepLinkValue: null,
        createdBy: '01USER00000000000000000001',
        createdAt: new Date(),
        updatedAt: null,
        deletedAt: null,
      }),
      createCampaign: vi.fn().mockResolvedValue(created),
      countUsersWithActiveDevices: vi.fn().mockResolvedValue(10),
      setTargetedUsers: vi.fn(),
      findCampaignById: vi.fn().mockResolvedValue(created),
    } as unknown as NotificationCampaignRepository;
    const uc = new CreateCampaignDraftUseCase(repo);
    await uc.execute({
      templateId: '01TEMPLATE0000000000000001',
      audienceType: 'all',
      createdBy: '01USER00000000000000000001',
    });
    expect(repo.createCampaign).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Dari template',
        body: 'Body template',
        imageUrl: 'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/campaigns/x.webp',
      }),
    );
  });
});

describe('ProcessCampaignDeliveryUseCase selected with image', () => {
  it('passes imageUrl to inbox and push', async () => {
    const imageUrl =
      'https://cdn.jsdelivr.net/gh/sambasku/images@main/assets/campaigns/x.webp';
    const c = campaign({
      status: 'sending',
      audienceType: 'selected',
      imageUrl,
    });
    const repo = {
      findCampaignById: vi
        .fn()
        .mockResolvedValueOnce(c)
        .mockResolvedValue({ ...c, status: 'completed' }),
      listPendingRecipients: vi
        .fn()
        .mockResolvedValueOnce([
          {
            id: '01REC000000000000000000001',
            campaignId: c.id,
            userId: '01USER00000000000000000002',
            status: 'pending',
            error: null,
            createdAt: new Date(),
            updatedAt: null,
          },
        ])
        .mockResolvedValueOnce([]),
      updateRecipientStatus: vi.fn(),
      updateRecipientsStatus: vi.fn(),
      incrementCampaignStats: vi.fn(),
      updateCampaignStatus: vi.fn(),
      countRecipientsByStatus: vi.fn().mockResolvedValue({
        pending: 0,
        sent: 1,
        failed: 0,
        skipped_no_token: 0,
      }),
    } as unknown as NotificationCampaignRepository;

    const notificationRepo = {
      create: vi.fn(),
      createMany: vi.fn().mockResolvedValue(1),
    } as unknown as NotificationRepository;

    const deviceTokenRepo = {
      listActiveFcmTokensByUserId: vi.fn(),
      revokeByFcmTokens: vi.fn().mockResolvedValue(0),
      listActiveFcmTokensByUserIds: vi
        .fn()
        .mockResolvedValue(new Map([['01USER00000000000000000002', ['token-a']]])),
    } as unknown as DeviceTokenRepository;

    const pushSender: PushSenderPort = {
      isConfigured: true,
      send: vi.fn().mockResolvedValue({ success: ['token-a'], failed: [], unregistered: [] }),
      sendToTopic: vi.fn(),
      sendBadgeSync: vi.fn(),
    };

    const uc = new ProcessCampaignDeliveryUseCase(
      repo,
      notificationRepo,
      deviceTokenRepo,
      pushSender,
    );
    await uc.execute({ campaignId: c.id });
    expect(notificationRepo.createMany).toHaveBeenCalledWith([
      expect.objectContaining({ imageUrl }),
    ]);
    expect(pushSender.send).toHaveBeenCalledWith(
      ['token-a'],
      expect.objectContaining({
        imageUrl,
        data: expect.objectContaining({ image_url: imageUrl }),
      }),
    );
  });
});

describe('ProcessCampaignDeliveryUseCase selected', () => {
  it('sends inbox + push per recipient then completes', async () => {
    const c = campaign({ status: 'sending', audienceType: 'selected' });
    const repo = {
      findCampaignById: vi
        .fn()
        .mockResolvedValueOnce(c)
        .mockResolvedValue({ ...c, status: 'completed' }),
      listPendingRecipients: vi
        .fn()
        .mockResolvedValueOnce([
          {
            id: '01REC000000000000000000001',
            campaignId: c.id,
            userId: '01USER00000000000000000002',
            status: 'pending',
            error: null,
            createdAt: new Date(),
            updatedAt: null,
          },
        ])
        .mockResolvedValueOnce([]),
      updateRecipientStatus: vi.fn(),
      updateRecipientsStatus: vi.fn(),
      incrementCampaignStats: vi.fn(),
      updateCampaignStatus: vi.fn(),
      countRecipientsByStatus: vi.fn().mockResolvedValue({
        pending: 0,
        sent: 1,
        failed: 0,
        skipped_no_token: 0,
      }),
    } as unknown as NotificationCampaignRepository;

    const notificationRepo = {
      create: vi.fn(),
      createMany: vi.fn().mockResolvedValue(1),
    } as unknown as NotificationRepository;

    const deviceTokenRepo = {
      listActiveFcmTokensByUserId: vi.fn(),
      revokeByFcmTokens: vi.fn().mockResolvedValue(0),
      listActiveFcmTokensByUserIds: vi
        .fn()
        .mockResolvedValue(new Map([['01USER00000000000000000002', ['token-a']]])),
    } as unknown as DeviceTokenRepository;

    const pushSender: PushSenderPort = {
      isConfigured: true,
      send: vi.fn().mockResolvedValue({
        success: ['token-a'],
        failed: ['token-mati'],
        unregistered: ['token-mati'],
      }),
      sendToTopic: vi.fn(),
      sendBadgeSync: vi.fn(),
    };

    const uc = new ProcessCampaignDeliveryUseCase(
      repo,
      notificationRepo,
      deviceTokenRepo,
      pushSender,
    );
    const result = await uc.execute({ campaignId: c.id });
    expect(notificationRepo.createMany).toHaveBeenCalled();
    expect(deviceTokenRepo.listActiveFcmTokensByUserIds).toHaveBeenCalled();
    expect(deviceTokenRepo.revokeByFcmTokens).toHaveBeenCalledTimes(1);
    expect(deviceTokenRepo.revokeByFcmTokens).toHaveBeenCalledWith(['token-mati']);
    expect(pushSender.send).toHaveBeenCalled();
    expect(result.done).toBe(true);
  });
});

describe('SendCampaignUseCase schedule', () => {
  it('sets scheduled when send_at is in the future', async () => {
    const future = new Date(Date.now() + 60_000);
    const c = campaign({ sendAt: future });
    const repo = {
      findCampaignById: vi.fn().mockResolvedValue(c),
      updateCampaignStatus: vi.fn(),
    } as unknown as NotificationCampaignRepository;
    const audit = { record: vi.fn() } as unknown as AuditLogRepository;
    const processDelivery = {
      execute: vi.fn(),
    } as unknown as ProcessCampaignDeliveryUseCase;

    const uc = new SendCampaignUseCase(repo, audit, processDelivery);
    await uc.execute({
      id: c.id,
      actorId: '01USER00000000000000000001',
    });
    expect(repo.updateCampaignStatus).toHaveBeenCalledWith(c.id, 'scheduled', {
      sendAt: future,
    });
    expect(processDelivery.execute).not.toHaveBeenCalled();
  });
});

describe('Campaign targetPlatform abstraction', () => {
  it('routes audience=all with targetPlatform=ios to iOS topic and filters inbox users by ios', async () => {
    const c = campaign({
      status: 'sending',
      audienceType: 'all',
      targetPlatform: 'ios',
    });
    const repo = {
      findCampaignById: vi
        .fn()
        .mockResolvedValueOnce(c)
        .mockResolvedValueOnce({ ...c, topicSent: true })
        .mockResolvedValue({ ...c, topicSent: true, status: 'completed' }),
      updateCampaignStatus: vi.fn(),
      incrementCampaignStats: vi.fn(),
      listActiveDeviceUserIds: vi
        .fn()
        .mockResolvedValueOnce({ userIds: ['01USER00000000000000000002'], nextCursor: null }),
    } as unknown as NotificationCampaignRepository;
    const notificationRepo = {
      create: vi.fn(),
      createMany: vi.fn().mockResolvedValue(1),
    } as unknown as NotificationRepository;
    const deviceTokenRepo = {
      listActiveFcmTokensByUserId: vi.fn(),
      revokeByFcmTokens: vi.fn().mockResolvedValue(0),
    } as unknown as DeviceTokenRepository;
    const pushSender: PushSenderPort = {
      isConfigured: true,
      send: vi.fn(),
      sendToTopic: vi.fn().mockResolvedValue(true),
      sendBadgeSync: vi.fn(),
    };

    const uc = new ProcessCampaignDeliveryUseCase(
      repo,
      notificationRepo,
      deviceTokenRepo,
      pushSender,
    );
    const result = await uc.execute({ campaignId: c.id });
    expect(pushSender.sendToTopic).toHaveBeenCalledWith(
      CAMPAIGN_FCM_TOPIC_IOS,
      expect.objectContaining({ title: c.title }),
    );
    expect(repo.listActiveDeviceUserIds).toHaveBeenCalledWith(
      expect.objectContaining({ platform: 'ios' }),
    );
    expect(result.done).toBe(true);
  });

  it('filters selected recipient tokens by targetPlatform=ios', async () => {
    const c = campaign({
      status: 'sending',
      audienceType: 'selected',
      targetPlatform: 'ios',
    });
    const repo = {
      findCampaignById: vi
        .fn()
        .mockResolvedValueOnce(c)
        .mockResolvedValue({ ...c, status: 'completed' }),
      listPendingRecipients: vi
        .fn()
        .mockResolvedValueOnce([
          {
            id: '01REC000000000000000000001',
            campaignId: c.id,
            userId: '01USER00000000000000000002',
            status: 'pending',
            error: null,
            createdAt: new Date(),
            updatedAt: null,
          },
        ])
        .mockResolvedValueOnce([]),
      updateRecipientStatus: vi.fn(),
      updateRecipientsStatus: vi.fn(),
      incrementCampaignStats: vi.fn(),
      updateCampaignStatus: vi.fn(),
      countRecipientsByStatus: vi.fn().mockResolvedValue({
        pending: 0,
        sent: 1,
        failed: 0,
        skipped_no_token: 0,
      }),
    } as unknown as NotificationCampaignRepository;
    const notificationRepo = {
      create: vi.fn(),
      createMany: vi.fn().mockResolvedValue(1),
    } as unknown as NotificationRepository;
    const deviceTokenRepo = {
      listActiveFcmTokensByUserId: vi.fn(),
      revokeByFcmTokens: vi.fn().mockResolvedValue(0),
      listActiveFcmTokensByUserIds: vi
        .fn()
        .mockResolvedValue(new Map([['01USER00000000000000000002', ['ios-token-1']]])),
    } as unknown as DeviceTokenRepository;
    const pushSender: PushSenderPort = {
      isConfigured: true,
      send: vi.fn().mockResolvedValue({ success: ['ios-token-1'], failed: [], unregistered: [] }),
      sendToTopic: vi.fn(),
      sendBadgeSync: vi.fn(),
    };

    const uc = new ProcessCampaignDeliveryUseCase(
      repo,
      notificationRepo,
      deviceTokenRepo,
      pushSender,
    );
    await uc.execute({ campaignId: c.id });
    expect(deviceTokenRepo.listActiveFcmTokensByUserIds).toHaveBeenCalledWith(
      ['01USER00000000000000000002'],
      'ios',
    );
    expect(pushSender.send).toHaveBeenCalledWith(['ios-token-1'], expect.anything());
  });

  it('estimates audience with by_platform breakdown', async () => {
    const repo = {
      countUsersWithActiveDevices: vi.fn().mockResolvedValue(4),
      countActiveDevicesByPlatform: vi.fn().mockResolvedValue({ android: 10, ios: 4 }),
    } as unknown as NotificationCampaignRepository;
    const uc = new EstimateCampaignAudienceUseCase(repo);
    const res = await uc.execute({ audienceType: 'all', targetPlatform: 'ios' });
    expect(repo.countUsersWithActiveDevices).toHaveBeenCalledWith('ios');
    expect(res).toEqual({
      users_with_device: 4,
      devices: 4,
      by_platform: { android: 10, ios: 4 },
    });
  });
});
