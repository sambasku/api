import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ServiceUnavailableError, UnauthorizedError } from '@/shared/errors/app-error';
import type {
  AppleIdTokenClaims,
  AppleNotificationEvent,
  AppleTokenVerifierPort,
} from '../application/ports/apple-token-verifier.port';

const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
const APPLE_ISSUER = 'https://appleid.apple.com';

const invalidToken = () =>
  new UnauthorizedError('INVALID_APPLE_TOKEN', 'Tidak bisa masuk dengan Apple.');

function parsePrivateEmail(raw: unknown): boolean {
  return raw === true || raw === 'true';
}

function parseEventsClaim(payload: Record<string, unknown>): AppleNotificationEvent {
  const events = payload.events;
  if (!events || typeof events !== 'object' || Array.isArray(events)) {
    throw invalidToken();
  }
  const rec = events as Record<string, unknown>;
  const type = typeof rec.type === 'string' ? rec.type : '';
  const sub = typeof rec.sub === 'string' ? rec.sub : '';
  if (!type || !sub) throw invalidToken();
  const email = typeof rec.email === 'string' ? rec.email : null;
  const eventTime =
    typeof rec.event_time === 'number'
      ? rec.event_time
      : typeof rec.event_time === 'string'
        ? Number(rec.event_time)
        : undefined;
  return {
    type,
    sub,
    email,
    isPrivateEmail: parsePrivateEmail(rec.is_private_email),
    eventTime: Number.isFinite(eventTime) ? eventTime : undefined,
  };
}

export class AppleTokenVerifier implements AppleTokenVerifierPort {
  private jwks?: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly clientId: string | undefined) {}

  private audience(): string {
    const audience = this.clientId?.trim();
    if (!audience) {
      throw new ServiceUnavailableError(
        'APPLE_AUTH_UNAVAILABLE',
        'Masuk dengan Apple sedang tidak tersedia.',
      );
    }
    return audience;
  }

  private async verifyJws(jws: string) {
    this.jwks ??= createRemoteJWKSet(new URL(APPLE_JWKS_URL));
    return jwtVerify(jws, this.jwks, {
      issuer: APPLE_ISSUER,
      audience: this.audience(),
    });
  }

  async verify(identityToken: string): Promise<AppleIdTokenClaims> {
    try {
      const { payload } = await this.verifyJws(identityToken);
      const sub = typeof payload.sub === 'string' ? payload.sub : '';
      if (!sub) throw invalidToken();
      const email = typeof payload.email === 'string' ? payload.email : null;
      return {
        sub,
        email,
        isPrivateEmail: parsePrivateEmail(payload.is_private_email),
      };
    } catch (err) {
      if (err instanceof ServiceUnavailableError) throw err;
      if (err instanceof UnauthorizedError && err.errorCode === 'INVALID_APPLE_TOKEN') {
        throw err;
      }
      throw invalidToken();
    }
  }

  async verifyServerNotification(jws: string): Promise<AppleNotificationEvent> {
    try {
      const { payload } = await this.verifyJws(jws);
      return parseEventsClaim(payload as Record<string, unknown>);
    } catch (err) {
      if (err instanceof ServiceUnavailableError) throw err;
      throw invalidToken();
    }
  }
}