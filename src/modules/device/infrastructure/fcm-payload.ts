import type { PushMessage } from '../application/ports/push-sender.port';
import { pushBodyText } from './push-body';

export type FcmTarget = { token: string } | { topic: string };

export const FCM_DATA_BADGE_SYNC = 'badge_sync' as const;

/**
 * Bangun payload FCM HTTP v1 lintas platform (Android + iOS APNs).
 * - Android: notification + optional android.notification.image. Jangan set
 *   android.channel_id agar background notif memakai channel default FCM;
 *   channel AwesomeNotifications (`sambasku_notifications`) hanya untuk foreground.
 * - iOS (APNs): headers alert/priority 10, aps.sound default, mutable-content
 *   + fcm_options.image saat ada gambar.
 */
/** Tanpa blok `notification` — hanya data + APNs badge (iOS background). */
export function buildFcmBadgeSyncPayload(
  target: FcmTarget,
  badge: number,
  unreadCount: number,
) {
  return {
    message: {
      ...target,
      data: {
        type: FCM_DATA_BADGE_SYNC,
        unread_count: String(unreadCount),
      },
      apns: {
        headers: {
          'apns-push-type': 'background',
          'apns-priority': '5',
        },
        payload: {
          aps: {
            badge,
            'content-available': 1,
          },
        },
      },
      android: {
        priority: 'normal' as const,
      },
    },
  };
}

export function buildFcmMessagePayload(target: FcmTarget, message: PushMessage) {
  const data: Record<string, string> = {
    ...(message.data ?? {}),
    ...(message.bodyType ? { body_type: message.bodyType } : {}),
    // Android background: handler sync icon dari data tanpa buka app.
    ...(message.badge != null ? { unread_count: String(message.badge) } : {}),
  };

  return {
    message: {
      ...target,
      notification: {
        title: message.title,
        // Tray OS tidak merender HTML/Markdown; inbox tetap memakai body asli.
        body: pushBodyText(message.body, message.bodyType),
        ...(message.imageUrl ? { image: message.imageUrl } : {}),
      },
      ...(message.imageUrl
        ? { android: { notification: { image: message.imageUrl } } }
        : {}),
      apns: {
        headers: {
          'apns-push-type': 'alert',
          'apns-priority': '10',
        },
        payload: {
          aps: {
            sound: 'default',
            ...(message.badge != null ? { badge: message.badge } : {}),
            ...(message.imageUrl ? { 'mutable-content': 1 } : {}),
          },
        },
        ...(message.imageUrl ? { fcm_options: { image: message.imageUrl } } : {}),
      },
      ...(Object.keys(data).length > 0 ? { data } : {}),
    },
  };
}
