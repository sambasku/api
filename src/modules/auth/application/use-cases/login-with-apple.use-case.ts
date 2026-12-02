import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AuditLogRepository } from '@/modules/audit/domain/repositories/audit-log.repository';
import type { RecordActivityEventUseCase } from '@/modules/activity/application/use-cases/record-activity-event.use-case';
import { Email } from '../../domain/value-objects/email.vo';
import type { UserRepository } from '../../domain/repositories/user.repository';
import type { AuthIdentityRepository } from '../../domain/repositories/auth-identity.repository';
import type { RefreshTokenRepository } from '../../domain/repositories/refresh-token.repository';
import type { User } from '../../domain/entities/user.entity';
import type { AuthIdentity } from '../../domain/entities/auth-identity.entity';
import type { LoginMeta } from '../dto/login.dto';
import type { AppleLoginDto } from '../dto/apple-login.dto';
import type { ConsentInput } from '@/modules/legal/application/utils/validate-consents';
import type { AppleTokenVerifierPort } from '../ports/apple-token-verifier.port';
import type { TokenServicePort } from '../ports/token-service.port';
import { issueLoginSession, type LoginResult } from '../utils/issue-login-session';
import { SocialConsentService } from '../utils/social-consent';
import { buildUsernameCandidates, syntheticOauthEmail } from '../utils/username-slug';
import { emitUserJoined } from '../utils/emit-user-joined';

const APPLE_PROVIDER = 'apple';
const INVALID_MESSAGE = 'Tidak bisa masuk dengan Apple.';

function invalidAppleToken(): UnauthorizedError {
  return new UnauthorizedError('INVALID_APPLE_TOKEN', INVALID_MESSAGE);
}

function displayNameFromProfile(
  dto: AppleLoginDto,
  emailFallback: string,
): string {
  const parts = [dto.profile?.givenName, dto.profile?.familyName]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter((p) => p.length > 0);
  const joined = parts.join(' ').trim();
  return (joined || emailFallback.split('@')[0] || 'Pengguna').slice(0, 100);
}

export class LoginWithAppleUseCase {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly identityRepo: AuthIdentityRepository,
    private readonly verifier: AppleTokenVerifierPort,
    private readonly tokenService: TokenServicePort,
    private readonly refreshTokenRepo: RefreshTokenRepository,
    private readonly auditRepo: AuditLogRepository,
    private readonly consent: SocialConsentService,
    private readonly accessTokenTtlSeconds: number,
    private readonly refreshTokenTtlSeconds: number,
    private readonly activityEvents?: RecordActivityEventUseCase,
  ) {}

  async execute(dto: AppleLoginDto, meta: LoginMeta = {}, requestId?: string | null): Promise<LoginResult> {
    const claims = await this.verifier.verify(dto.identityToken);

    const identity = await this.identityRepo.findByProvider(APPLE_PROVIDER, claims.sub);
    if (identity) {
      return this.sessionForExistingIdentity(identity, meta, dto.consents);
    }

    const rawEmail = claims.email?.trim() ?? '';
    if (!rawEmail) {
      throw invalidAppleToken();
    }
    const providerEmail = Email.create(rawEmail).value;

    const emailTaken = await this.userRepo.findByEmail(providerEmail);
    const email = emailTaken ? syntheticOauthEmail('apple', claims.sub) : providerEmail;

    await this.consent.assertForNewUser(dto.consents);

    const preferredName = displayNameFromProfile(dto, providerEmail);
    const usernameCandidates = buildUsernameCandidates(preferredName, providerEmail, 'apple');

    const created = await this.identityRepo.createUserWithGoogleIdentity(
      {
        username: usernameCandidates[0],
        usernameCandidates,
        displayName: preferredName,
        email,
        phone: null,
        passwordHash: null,
        emailVerified: true,
      },
      {
        provider: APPLE_PROVIDER,
        providerUserId: claims.sub,
        emailAtProvider: providerEmail,
      },
    );

    if (!created.created) {
      return this.sessionForExistingIdentity(created.identity, meta, dto.consents, created.user);
    }

    const { needsConsent } = await this.consent.recordForLogin(
      created.user.id,
      dto.consents,
      { clientId: meta.clientId, requestId: requestId ?? null },
    );

    await this.auditRepo.record({
      userId: created.user.id,
      action: 'create',
      entityType: 'user',
      entityId: created.user.id,
      newData: {
        username: created.user.username,
        email: created.user.email,
        phone: null,
        role: created.user.role,
        via: 'apple',
      },
      requestId: requestId ?? null,
    });

    await emitUserJoined(this.activityEvents, created.user.id);

    const result = await this.issue(created.user, meta);
    return needsConsent ? { ...result, requiresConsent: true } : result;
  }

  private async sessionForExistingIdentity(
    identity: AuthIdentity,
    meta: LoginMeta,
    consents: ConsentInput[] | undefined,
    knownUser?: User,
  ): Promise<LoginResult> {
    if (identity.deletedAt) throw invalidAppleToken();
    const user = knownUser ?? (await this.userRepo.findById(identity.userId));
    if (!user || user.deletedAt || !user.isActive) throw invalidAppleToken();

    const { needsConsent } = await this.consent.recordForLogin(user.id, consents, {
      clientId: meta.clientId,
    });

    const result = await this.issue(user, meta);
    return needsConsent ? { ...result, requiresConsent: true } : result;
  }

  private async issue(user: User, meta: LoginMeta): Promise<LoginResult> {
    let roles = user.roles;
    if (roles.length === 0) {
      await this.userRepo.setRoles(user.id, ['contributor']);
      roles = ['contributor'];
    }
    return issueLoginSession(
      {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        roles,
        avatarUrl: user.avatarUrl,
      },
      {
        tokenService: this.tokenService,
        refreshTokenRepo: this.refreshTokenRepo,
        accessTokenTtlSeconds: this.accessTokenTtlSeconds,
        refreshTokenTtlSeconds: this.refreshTokenTtlSeconds,
      },
      meta,
    );
  }
}