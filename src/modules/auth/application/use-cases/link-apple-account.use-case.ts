import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '@/shared/errors/app-error';
import type { UserRepository } from '../../domain/repositories/user.repository';
import type { AuthIdentityRepository } from '../../domain/repositories/auth-identity.repository';
import type { AppleTokenVerifierPort } from '../ports/apple-token-verifier.port';
import type { AuthIdentity } from '../../domain/entities/auth-identity.entity';

const APPLE_PROVIDER = 'apple';

export class LinkAppleAccountUseCase {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly identityRepo: AuthIdentityRepository,
    private readonly verifier: AppleTokenVerifierPort,
  ) {}

  async execute(userId: string, identityToken: string): Promise<AuthIdentity> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Sesi tidak valid');
    }

    const claims = await this.verifier.verify(identityToken);
    return this.identityRepo.link(userId, {
      provider: APPLE_PROVIDER,
      providerUserId: claims.sub,
      emailAtProvider: claims.email,
    });
  }
}

export class UnlinkAppleAccountUseCase {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly identityRepo: AuthIdentityRepository,
  ) {}

  async execute(userId: string): Promise<void> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Sesi tidak valid');
    }

    const active = await this.identityRepo.findActiveByUserAndProvider(userId, APPLE_PROVIDER);
    if (!active) {
      throw new NotFoundError('APPLE_NOT_LINKED', 'Akun Apple belum terhubung.');
    }

    const allActive = await this.identityRepo.listActiveByUserId(userId);
    const hasPassword = user.passwordHash !== null;
    const otherIdentities = allActive.filter((i) => i.provider !== APPLE_PROVIDER);
    if (!hasPassword && otherIdentities.length === 0) {
      throw new ConflictError(
        'LAST_AUTH_METHOD',
        'Setel password dulu sebelum melepas Apple. Buat password dari menu profil.',
      );
    }

    await this.identityRepo.unlink(userId, APPLE_PROVIDER, userId);
  }
}