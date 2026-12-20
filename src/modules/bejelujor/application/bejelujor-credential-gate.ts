import type { AppleTokenClientPort } from '@/modules/auth/application/ports/apple-token-client.port';
import type { PasswordHasherPort } from '@/modules/auth/application/ports/password-hasher.port';
import type { AuthIdentityRepository } from '@/modules/auth/domain/repositories/auth-identity.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { BadRequestError, UnauthorizedError, ValidationError } from '@/shared/errors/app-error';

const APPLE_PROVIDER = 'apple';

export interface BejelujorCredentialInput {
  password?: string | null;
  appleAuthorizationCode?: string | null;
}

export interface BejelujorCredentialGate {
  assert(userId: string, input: BejelujorCredentialInput): Promise<void>;
}

export interface BejelujorCredentialGateDeps {
  userRepo: UserRepository;
  hasher: PasswordHasherPort;
  identityRepo?: AuthIdentityRepository;
  appleTokenClient?: AppleTokenClientPort;
}

/** Verifikasi kata sandi (atau Apple reauth) sebelum aksi owner destruktif silsilah. */
export function createBejelujorCredentialGate(
  deps: BejelujorCredentialGateDeps,
): BejelujorCredentialGate {
  const { userRepo, hasher, identityRepo, appleTokenClient } = deps;

  return {
    async assert(userId, input) {
      const user = await userRepo.findById(userId);
      if (!user || user.deletedAt) {
        throw new UnauthorizedError('UNAUTHORIZED', 'Sesi tidak valid');
      }

      if (user.passwordHash) {
        const password = input.password?.trim() ?? '';
        if (!password) {
          throw new ValidationError([{ field: 'password', message: 'Kata sandi wajib diisi' }]);
        }
        const match = await hasher.compare(password, user.passwordHash);
        if (!match) {
          throw new UnauthorizedError('INVALID_CREDENTIALS', 'Kata sandi salah');
        }
        return;
      }

      if (!identityRepo || !appleTokenClient?.isConfigured()) return;

      const apple = await identityRepo.findActiveByUserAndProvider(userId, APPLE_PROVIDER);
      if (!apple) return;

      const code = input.appleAuthorizationCode?.trim() ?? '';
      if (!code) {
        throw new BadRequestError(
          'APPLE_REAUTH_REQUIRED',
          'Konfirmasi Sign in with Apple dulu untuk melanjutkan.',
        );
      }

      await appleTokenClient.verifyAuthorizationCode(code);
    },
  };
}

/** Hanya unit test bejelujor yang tidak menguji gate kata sandi. */
export const noopBejelujorCredentialGate: BejelujorCredentialGate = {
  async assert() {},
};