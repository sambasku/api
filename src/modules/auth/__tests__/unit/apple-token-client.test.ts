import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { exportPKCS8, generateKeyPair } from 'jose';
import { AppleTokenClient } from '../../infrastructure/apple-token-client';
describe('AppleTokenClient', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('isConfigured false bila salah satu kredensial kosong', () => {
    const client = new AppleTokenClient({
      clientId: 'com.iamutaki.sambasku.staging',
      teamId: 'WXD9A97KKA',
      keyId: '9S24T63A7S',
      privateKeyPem: undefined,
    });
    expect(client.isConfigured()).toBe(false);
  });

  it('revokeWithAuthorizationCode tukar code lalu revoke refresh_token', async () => {
    const { privateKey } = await generateKeyPair('ES256', { extractable: true });
    const privateKeyPem = await exportPKCS8(privateKey);

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ refresh_token: 'rt-1', access_token: 'at-1' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    const client = new AppleTokenClient({
      clientId: 'com.iamutaki.sambasku.staging',
      teamId: 'WXD9A97KKA',
      keyId: '9S24T63A7S',
      privateKeyPem,
    });
    expect(client.isConfigured()).toBe(true);

    await client.revokeWithAuthorizationCode('auth-code-1');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const tokenCall = fetchMock.mock.calls[0];
    expect(tokenCall[0]).toBe('https://appleid.apple.com/auth/token');
    const tokenBody = new URLSearchParams(tokenCall[1].body as string);
    expect(tokenBody.get('grant_type')).toBe('authorization_code');
    expect(tokenBody.get('code')).toBe('auth-code-1');
    expect(tokenBody.get('client_id')).toBe('com.iamutaki.sambasku.staging');
    expect(tokenBody.get('client_secret')).toBeTruthy();

    const revokeCall = fetchMock.mock.calls[1];
    expect(revokeCall[0]).toBe('https://appleid.apple.com/auth/revoke');
    const revokeBody = new URLSearchParams(revokeCall[1].body as string);
    expect(revokeBody.get('token')).toBe('rt-1');
    expect(revokeBody.get('token_type_hint')).toBe('refresh_token');
  });

  it('verifyAuthorizationCode hanya tukar code, tidak revoke', async () => {
    const { privateKey } = await generateKeyPair('ES256', { extractable: true });
    const privateKeyPem = await exportPKCS8(privateKey);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ refresh_token: 'rt-2', access_token: 'at-2' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const client = new AppleTokenClient({
      clientId: 'com.iamutaki.sambasku.staging',
      teamId: 'WXD9A97KKA',
      keyId: '9S24T63A7S',
      privateKeyPem,
    });

    await client.verifyAuthorizationCode('auth-code-2');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://appleid.apple.com/auth/token');
  });

  it('gagal tukar code → APPLE_REVOKE_FAILED, tidak lanjut revoke', async () => {
    const { privateKey } = await generateKeyPair('ES256', { extractable: true });
    const privateKeyPem = await exportPKCS8(privateKey);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
    );

    const client = new AppleTokenClient({
      clientId: 'com.iamutaki.sambasku.staging',
      teamId: 'WXD9A97KKA',
      keyId: '9S24T63A7S',
      privateKeyPem,
    });

    await expect(client.revokeWithAuthorizationCode('bad')).rejects.toMatchObject({
      errorCode: 'APPLE_REVOKE_FAILED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
