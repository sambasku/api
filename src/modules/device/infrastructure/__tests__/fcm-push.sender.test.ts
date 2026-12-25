import { afterEach, describe, expect, it, vi } from 'vitest';

import { FcmPushSender, NoopPushSender } from '../fcm-push.sender';

vi.mock('@/shared/logging/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock('@/shared/google/service-account-token', () => ({
  getGoogleAccessToken: vi.fn().mockResolvedValue('akses-uji'),
}));

const fcmError = (status: number, errorCode?: string) =>
  new Response(
    JSON.stringify({
      error: {
        code: status,
        ...(errorCode
          ? {
              details: [
                { '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode },
              ],
            }
          : {}),
      },
    }),
    { status },
  );

const RESPONSES: Record<string, () => Response> = {
  ok: () => new Response('{}', { status: 200 }),
  mati: () => fcmError(404, 'UNREGISTERED'),
  '404-polos': () => fcmError(404),
  kuota: () => fcmError(429, 'QUOTA_EXCEEDED'),
  rusak: () => new Response('<html>Bad Gateway</html>', { status: 502 }),
};
const TOKENS = Object.keys(RESPONSES);
const EXPECTED = {
  success: ['ok'],
  failed: ['mati', '404-polos', 'kuota', 'rusak'],
  unregistered: ['mati'],
};

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: { body: string }) =>
      RESPONSES[JSON.parse(init.body).message.token](),
    ),
  );
}

describe('FcmPushSender', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('hanya errorCode UNREGISTERED yang dianggap token mati', async () => {
    stubFetch();
    const sender = new FcmPushSender('proyek', 'email', 'kunci');
    expect(await sender.send(TOKENS, { title: 't', body: 'b' })).toEqual(EXPECTED);
    expect(await sender.sendBadgeSync(TOKENS, 1, 1)).toEqual(EXPECTED);
  });

  it('daftar kosong dan NoopPushSender tidak punya token mati', async () => {
    const empty = { success: [], failed: [], unregistered: [] };
    const sender = new FcmPushSender('proyek', 'email', 'kunci');
    expect(await sender.send([], { title: 't', body: 'b' })).toEqual(empty);
    expect(await new NoopPushSender().send(['a'], { title: 't', body: 'b' })).toEqual({
      ...empty,
      failed: ['a'],
    });
  });
});
