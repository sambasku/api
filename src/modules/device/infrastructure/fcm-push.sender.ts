import { logger } from '@/shared/logging/logger';
import { getGoogleAccessToken } from '@/shared/google/service-account-token';
import type { PushMessage, PushSendResult, PushSenderPort } from '../application/ports/push-sender.port';
import { buildFcmBadgeSyncPayload, buildFcmMessagePayload } from './fcm-payload';

export { buildFcmBadgeSyncPayload, buildFcmMessagePayload, type FcmTarget } from './fcm-payload';

function getFcmAccessToken(clientEmail: string, privateKey: string): Promise<string> {
  return getGoogleAccessToken({ clientEmail, privateKey }, 'https://www.googleapis.com/auth/firebase.messaging');
}

type PushOutcome = 'ok' | 'failed' | 'unregistered';

/**
 * Token mati HANYA bila FCM menyebut errorCode UNREGISTERED. 404 saja tidak
 * cukup: project_id yang salah juga 404 dan akan mencabut semua token.
 */
function isUnregistered(errBody: string): boolean {
  try {
    const details: unknown = JSON.parse(errBody)?.error?.details;
    return (
      Array.isArray(details) && details.some((detail) => detail?.errorCode === 'UNREGISTERED')
    );
  } catch {
    return false;
  }
}

function toSendResult(fcmTokens: string[], outcomes: PushOutcome[]): PushSendResult {
  return {
    success: fcmTokens.filter((_, i) => outcomes[i] === 'ok'),
    failed: fcmTokens.filter((_, i) => outcomes[i] !== 'ok'),
    unregistered: fcmTokens.filter((_, i) => outcomes[i] === 'unregistered'),
  };
}

async function pushOneRaw(
  accessToken: string,
  projectId: string,
  fcmToken: string,
  payload: { message: Record<string, unknown> },
  logLabel: string,
): Promise<PushOutcome> {
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  if (res.ok) {
    logger.info({ token_prefix: fcmToken.slice(0, 16) }, logLabel);
    return 'ok';
  }
  const errBody = await res.text();
  logger.warn(
    { status: res.status, body: errBody, token_prefix: fcmToken.slice(0, 16) },
    `${logLabel} failed`,
  );
  return isUnregistered(errBody) ? 'unregistered' : 'failed';
}

async function pushOne(
  accessToken: string,
  projectId: string,
  fcmToken: string,
  message: PushMessage,
): Promise<PushOutcome> {
  const payload = buildFcmMessagePayload({ token: fcmToken }, message);
  return pushOneRaw(accessToken, projectId, fcmToken, payload, 'fcm push ok');
}

async function pushBadgeSyncOne(
  accessToken: string,
  projectId: string,
  fcmToken: string,
  badge: number,
  unreadCount: number,
): Promise<PushOutcome> {
  const payload = buildFcmBadgeSyncPayload({ token: fcmToken }, badge, unreadCount);
  return pushOneRaw(accessToken, projectId, fcmToken, payload, 'fcm badge sync ok');
}

async function pushTopic(
  accessToken: string,
  projectId: string,
  topic: string,
  message: PushMessage,
): Promise<boolean> {
  const payload = buildFcmMessagePayload({ topic }, message);

  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  if (res.ok) {
    logger.info({ topic }, 'fcm topic push ok');
    return true;
  }
  const errBody = await res.text();
  logger.warn({ status: res.status, body: errBody, topic }, 'fcm topic push failed');
  return false;
}

export class FcmPushSender implements PushSenderPort {
  readonly isConfigured = true;

  constructor(
    private readonly projectId: string,
    private readonly clientEmail: string,
    private readonly privateKey: string,
  ) {}

  async send(fcmTokens: string[], message: PushMessage): Promise<PushSendResult> {
    if (fcmTokens.length === 0) return { success: [], failed: [], unregistered: [] };
    const accessToken = await getFcmAccessToken(this.clientEmail, this.privateKey);
    const outcomes = await Promise.all(
      fcmTokens.map((token) =>
        pushOne(accessToken, this.projectId, token, message),
      ),
    );
    return toSendResult(fcmTokens, outcomes);
  }

  async sendBadgeSync(
    fcmTokens: string[],
    badge: number,
    unreadCount: number,
  ): Promise<PushSendResult> {
    if (fcmTokens.length === 0) return { success: [], failed: [], unregistered: [] };
    const accessToken = await getFcmAccessToken(this.clientEmail, this.privateKey);
    const outcomes = await Promise.all(
      fcmTokens.map((token) =>
        pushBadgeSyncOne(accessToken, this.projectId, token, badge, unreadCount),
      ),
    );
    return toSendResult(fcmTokens, outcomes);
  }

  async sendToTopic(topic: string, message: PushMessage): Promise<boolean> {
    const accessToken = await getFcmAccessToken(this.clientEmail, this.privateKey);
    return pushTopic(accessToken, this.projectId, topic, message);
  }
}

/** No-op bila FIREBASE_* belum di-set - boot tetap aman. */
export class NoopPushSender implements PushSenderPort {
  readonly isConfigured = false;

  async send(fcmTokens: string[], _message: PushMessage): Promise<PushSendResult> {
    return { success: [], failed: [...fcmTokens], unregistered: [] };
  }

  async sendBadgeSync(
    fcmTokens: string[],
    _badge: number,
    _unreadCount: number,
  ): Promise<PushSendResult> {
    return { success: [], failed: [...fcmTokens], unregistered: [] };
  }

  async sendToTopic(_topic: string, _message: PushMessage): Promise<boolean> {
    return false;
  }
}
