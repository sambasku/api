import type { AuthIdentityRepository } from '../../domain/repositories/auth-identity.repository';
import type { RefreshTokenRepository } from '../../domain/repositories/refresh-token.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';
import type { AppleTokenVerifierPort } from '../ports/apple-token-verifier.port';

const APPLE_PROVIDER = 'apple';

/**
 * Webhook Sign in with Apple (server-to-server).
 * V1: verifikasi JWS + unlink/revoke pada consent-revoked / account-deleted.
 */
export class ProcessAppleServerNotificationUseCase {
  constructor(
    private readonly identityRepo: AuthIdentityRepository,
    private readonly userRepo: UserRepository,
    private readonly refreshTokenRepo: RefreshTokenRepository,
    private readonly verifier: AppleTokenVerifierPort,
  ) {}

  async execute(payloadJws: string): Promise<void> {
    const event = await this.verifier.verifyServerNotification(payloadJws);
    const identity = await this.identityRepo.findByProvider(APPLE_PROVIDER, event.sub);
    if (!identity || identity.deletedAt) return;

    if (event.type === 'email-enabled' || event.type === 'email-disabled') {
      if (event.email?.trim()) {
        await this.identityRepo.link(identity.userId, {
          provider: APPLE_PROVIDER,
          providerUserId: event.sub,
          emailAtProvider: event.email.trim(),
        });
      }
      return;
    }

    if (event.type === 'consent-revoked' || event.type === 'account-deleted') {
      const user = await this.userRepo.findById(identity.userId);
      if (!user || user.deletedAt) return;
      await this.identityRepo.unlink(identity.userId, APPLE_PROVIDER, user.id);
      await this.refreshTokenRepo.revokeAllForUser(user.id);
    }
  }
}