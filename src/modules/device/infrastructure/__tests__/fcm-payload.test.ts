import { describe, expect, it } from 'vitest';

import { buildFcmBadgeSyncPayload, buildFcmMessagePayload, FCM_DATA_BADGE_SYNC } from '../fcm-payload';

describe('buildFcmMessagePayload', () => {
  it('includes aps.badge when message.badge is set', () => {
    const payload = buildFcmMessagePayload(
      { token: 'tok' },
      {
        title: 'Judul',
        body: 'Isi',
        badge: 3,
      },
    );

    expect(payload.message.apns.payload.aps.badge).toBe(3);
    expect(payload.message.data?.unread_count).toBe('3');
  });

  it('omits aps.badge when message.badge is undefined', () => {
    const payload = buildFcmMessagePayload(
      { token: 'tok' },
      {
        title: 'Judul',
        body: 'Isi',
      },
    );

    expect(payload.message.apns.payload.aps).not.toHaveProperty('badge');
    expect(payload.message.data?.unread_count).toBeUndefined();
  });

  it('badge sync: data-only dengan aps.badge background', () => {
    const payload = buildFcmBadgeSyncPayload({ token: 'tok' }, 2, 5);

    expect(payload.message.data).toEqual({
      type: FCM_DATA_BADGE_SYNC,
      unread_count: '5',
    });
    expect('notification' in payload.message).toBe(false);
    expect(payload.message.apns.headers['apns-push-type']).toBe('background');
    expect(payload.message.apns.payload.aps.badge).toBe(2);
    expect(payload.message.apns.payload.aps['content-available']).toBe(1);
  });
});