import { importPKCS8, SignJWT } from 'jose';
import { BadGatewayError, BadRequestError, ServiceUnavailableError } from '@/shared/errors/app-error';
import type { AppleTokenClientPort } from '../application/ports/apple-token-client.port';

const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const APPLE_AUD = 'https://appleid.apple.com';
/** Client secret JWT hidup 5 menit - cukup untuk satu tukar+revoke. */
const CLIENT_SECRET_TTL_SEC = 300;

export interface AppleTokenClientOptions {
  clientId?: string;
  teamId?: string;
  keyId?: string;
  privateKeyPem?: string;
}

export class AppleTokenClient implements AppleTokenClientPort {
  constructor(private readonly opts: AppleTokenClientOptions) {}

  isConfigured(): boolean {
    return Boolean(
      this.opts.clientId?.trim() &&
        this.opts.teamId?.trim() &&
        this.opts.keyId?.trim() &&
        this.opts.privateKeyPem?.trim(),
    );
  }

  async verifyAuthorizationCode(authorizationCode: string): Promise<void> {
    await this.exchangeAuthorizationCode(authorizationCode, {
      emptyCode: 'Konfirmasi Sign in with Apple dulu untuk melanjutkan.',
      exchangeFailed: 'Gagal memverifikasi Sign in with Apple. Coba lagi.',
      missingToken: 'Gagal memverifikasi Sign in with Apple. Coba lagi.',
    });
  }

  async revokeWithAuthorizationCode(authorizationCode: string): Promise<void> {
    const exchanged = await this.exchangeAuthorizationCode(authorizationCode, {
      emptyCode: 'Konfirmasi Sign in with Apple dulu sebelum menghapus akun.',
      exchangeFailed: 'Gagal memverifikasi Sign in with Apple. Coba lagi dari layar Hapus akun.',
      missingToken: 'Gagal memverifikasi Sign in with Apple. Coba lagi dari layar Hapus akun.',
    });

    const clientSecret = await this.createClientSecret();
    const clientId = this.opts.clientId!.trim();

    const revokeRes = await fetch(APPLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        token: exchanged.token,
        token_type_hint: exchanged.tokenTypeHint,
      }).toString(),
    });

    if (!revokeRes.ok) {
      throw new BadGatewayError(
        'APPLE_REVOKE_FAILED',
        'Gagal mencabut akses Apple. Coba lagi dari layar Hapus akun.',
      );
    }
  }

  private async exchangeAuthorizationCode(
    authorizationCode: string,
    messages: {
      emptyCode: string;
      exchangeFailed: string;
      missingToken: string;
    },
  ): Promise<{ token: string; tokenTypeHint: 'refresh_token' | 'access_token' }> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableError(
        'APPLE_AUTH_UNAVAILABLE',
        'Sign in with Apple belum dikonfigurasi di server.',
      );
    }

    const code = authorizationCode.trim();
    if (!code) {
      throw new BadRequestError('APPLE_REAUTH_REQUIRED', messages.emptyCode);
    }

    const clientSecret = await this.createClientSecret();
    const clientId = this.opts.clientId!.trim();

    const tokenRes = await fetch(APPLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
      }).toString(),
    });

    if (!tokenRes.ok) {
      throw new BadGatewayError('APPLE_REVOKE_FAILED', messages.exchangeFailed);
    }

    const tokenJson = (await tokenRes.json()) as {
      refresh_token?: string;
      access_token?: string;
    };
    const refreshToken = tokenJson.refresh_token?.trim();
    const accessToken = tokenJson.access_token?.trim();
    if (refreshToken) {
      return { token: refreshToken, tokenTypeHint: 'refresh_token' };
    }
    if (accessToken) {
      return { token: accessToken, tokenTypeHint: 'access_token' };
    }
    throw new BadGatewayError('APPLE_REVOKE_FAILED', messages.missingToken);
  }

  private async createClientSecret(): Promise<string> {
    const key = await importPKCS8(this.opts.privateKeyPem!.trim(), 'ES256');
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: this.opts.keyId!.trim() })
      .setIssuer(this.opts.teamId!.trim())
      .setIssuedAt(now)
      .setExpirationTime(now + CLIENT_SECRET_TTL_SEC)
      .setAudience(APPLE_AUD)
      .setSubject(this.opts.clientId!.trim())
      .sign(key);
  }
}
