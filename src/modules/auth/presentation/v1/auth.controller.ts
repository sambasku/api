import type { Context } from 'hono';
import { ForbiddenError, UnauthorizedError } from '@/shared/errors/app-error';
import { browserSignalHeaders, isBrowserClient } from './refresh-channel';
import type { AppVariables } from '@/shared/types';
import type { RegisterUserUseCase } from '../../application/use-cases/register-user.use-case';
import type { LoginUserUseCase, LoginResult } from '../../application/use-cases/login-user.use-case';
import type { RefreshTokenUseCase, RefreshResult } from '../../application/use-cases/refresh-token.use-case';
import type { LogoutUserUseCase } from '../../application/use-cases/logout-user.use-case';
import type { LogoutAllDevicesUseCase } from '../../application/use-cases/logout-all-devices.use-case';
import type { ForgotPasswordUseCase } from '../../application/use-cases/forgot-password.use-case';
import type { ResetPasswordUseCase } from '../../application/use-cases/reset-password.use-case';
import type { ChangePasswordUseCase } from '../../application/use-cases/change-password.use-case';
import type { SetPasswordUseCase } from '../../application/use-cases/set-password.use-case';
import type { VerifyEmailUseCase } from '../../application/use-cases/verify-email.use-case';
import type { ResendOtpUseCase } from '../../application/use-cases/resend-otp.use-case';
import type { LoginWithGoogleUseCase } from '../../application/use-cases/login-with-google.use-case';
import type { LoginWithFacebookUseCase } from '../../application/use-cases/login-with-facebook.use-case';
import type { LoginWithGithubUseCase } from '../../application/use-cases/login-with-github.use-case';
import type { LoginWithAppleUseCase } from '../../application/use-cases/login-with-apple.use-case';
import type {
  LinkGoogleAccountUseCase,
  ListAuthProvidersUseCase,
  UnlinkGoogleAccountUseCase,
} from '../../application/use-cases/link-google-account.use-case';
import type {
  LinkGithubAccountUseCase,
  UnlinkGithubAccountUseCase,
} from '../../application/use-cases/link-github-account.use-case';
import type {
  LinkAppleAccountUseCase,
  UnlinkAppleAccountUseCase,
} from '../../application/use-cases/link-apple-account.use-case';
import type { ProcessAppleServerNotificationUseCase } from '../../application/use-cases/process-apple-server-notification.use-case';
import type { GithubOauthCodeExchangerPort } from '../../application/ports/github-oauth-code-exchanger.port';
import type { RegisterBody } from './validators/register.validator';
import type { LoginBody } from './validators/login.validator';
import { resolveLoginIdentifier } from './validators/login.validator';
import type { GoogleLoginBody } from './validators/google-login.validator';
import type { GoogleLinkBody } from './validators/google-link.validator';
import type { AppleLoginBody } from './validators/apple-login.validator';
import type { AppleLinkBody } from './validators/apple-link.validator';
import type { AppleNotificationBody } from './validators/apple-notification.validator';
import type { FacebookLoginBody } from './validators/facebook-login.validator';
import type { GithubLoginBody } from './validators/github-login.validator';
import type { GithubLinkBody } from './validators/github-link.validator';
import type { ForgotPasswordBody } from './validators/forgot-password.validator';
import type { ResetPasswordBody } from './validators/reset-password.validator';
import type { ChangePasswordBody } from './validators/change-password.validator';
import type { SetPasswordBody } from './validators/set-password.validator';
import type { VerifyEmailBody, ResendOtpBody } from './validators/verify-email.validator';
import type { ResolveFirstPartyClientUseCase } from '@/modules/developer-oauth/application/use-cases/resolve-first-party-client.use-case';
import type { LoginMeta } from '../../application/dto/login.dto';
import {
  REFRESH_TOKEN_COOKIE,
  clearRefreshCookieVariants,
  getAllCookieValues,
  setRefreshTokenCookie,
} from './refresh-cookie';

export class AuthController {
  constructor(
    private readonly deps: {
      register: RegisterUserUseCase;
      login: LoginUserUseCase;
      refresh: RefreshTokenUseCase;
      logout: LogoutUserUseCase;
      logoutAll: LogoutAllDevicesUseCase;
      forgot: ForgotPasswordUseCase;
      reset: ResetPasswordUseCase;
      changePassword: ChangePasswordUseCase;
      setPassword: SetPasswordUseCase;
      verifyEmail: VerifyEmailUseCase;
      resendOtp: ResendOtpUseCase;
      google: LoginWithGoogleUseCase;
      facebook: LoginWithFacebookUseCase;
      github: LoginWithGithubUseCase;
      apple: LoginWithAppleUseCase;
      listProviders: ListAuthProvidersUseCase;
      linkGoogle: LinkGoogleAccountUseCase;
      unlinkGoogle: UnlinkGoogleAccountUseCase;
      linkGithub: LinkGithubAccountUseCase;
      unlinkGithub: UnlinkGithubAccountUseCase;
      linkApple: LinkAppleAccountUseCase;
      unlinkApple: UnlinkAppleAccountUseCase;
      processAppleNotification: ProcessAppleServerNotificationUseCase;
      githubCodeExchanger: GithubOauthCodeExchangerPort;
      resolveFirstPartyClient: ResolveFirstPartyClientUseCase;
    },
  ) {}

  async register(c: Context, body: RegisterBody) {
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    const user = await this.deps.register.execute(
      {
        name: body.name,
        email: body.email,
        phone: body.phone,
        password: body.password,
        clientId: body.client_id,
        consents: body.consents.map((item) => ({
          documentType: item.document_type,
          documentVersion: item.document_version,
        })),
      },
      requestId,
    );
    return c.json(
      {
        success: true as const,
        data: {
          user_id: user.id,
          username: user.username,
          email: user.email,
          phone: user.phone,
          verification_required: true as const,
        },
      },
      201,
    );
  }

  /**
   * Gerbang kanal token (issue #34): klien browser dilarang memakai jalur
   * body - refresh token harus tetap di cookie httpOnly yang tak
   * terjangkau JavaScript. Jalur body hanya untuk app native.
   */
  private assertNotBrowserBodyChannel(c: Context): void {
    if (isBrowserClient(browserSignalHeaders(c))) {
      throw new ForbiddenError(
        'REFRESH_CHANNEL_NOT_ALLOWED',
        'Browser wajib memakai cookie. Jalur body hanya untuk aplikasi native.',
      );
    }
  }

  async login(c: Context, body: LoginBody) {
    if (body.client_type === 'mobile') {
      this.assertNotBrowserBodyChannel(c);
    }
    const meta = await this.loginMetaWithClient(c, body.client_type, body.client_id);
    const result = await this.deps.login.execute(
      { identifier: resolveLoginIdentifier(body), password: body.password },
      meta,
    );
    return this.loginJson(c, body.client_type, result);
  }

  async google(c: Context, body: GoogleLoginBody) {
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    const meta = await this.loginMetaWithClient(c, body.client_type, body.client_id);
    const result = await this.deps.google.execute(
      {
        idToken: body.id_token,
        consents: body.consents?.map((item) => ({
          documentType: item.document_type,
          documentVersion: item.document_version,
        })),
      },
      meta,
      requestId,
    );
    return this.loginJson(c, body.client_type, result);
  }

  async facebook(c: Context, body: FacebookLoginBody) {
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    const meta = await this.loginMetaWithClient(c, body.client_type, body.client_id);
    const result = await this.deps.facebook.execute(
      {
        accessToken: body.access_token,
        consents: body.consents?.map((item) => ({
          documentType: item.document_type,
          documentVersion: item.document_version,
        })),
      },
      meta,
      requestId,
    );
    return this.loginJson(c, body.client_type, result);
  }

  async github(c: Context, body: GithubLoginBody) {
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    const meta = await this.loginMetaWithClient(c, body.client_type, body.client_id);
    const accessToken = await this.resolveGithubAccessToken(body);
    const result = await this.deps.github.execute(
      {
        accessToken,
        consents: body.consents?.map((item) => ({
          documentType: item.document_type,
          documentVersion: item.document_version,
        })),
      },
      meta,
      requestId,
    );
    return this.loginJson(c, body.client_type, result);
  }

  async apple(c: Context, body: AppleLoginBody) {
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    const meta = await this.loginMetaWithClient(c, body.client_type, body.client_id);
    const profile = body.profile;
    const result = await this.deps.apple.execute(
      {
        identityToken: body.identity_token,
        profile: profile
          ? {
              givenName: profile.given_name ?? null,
              familyName: profile.family_name ?? null,
            }
          : undefined,
        consents: body.consents?.map((item) => ({
          documentType: item.document_type,
          documentVersion: item.document_version,
        })),
      },
      meta,
      requestId,
    );
    return this.loginJson(c, body.client_type, result);
  }

  async appleNotification(c: Context, body: AppleNotificationBody) {
    await this.deps.processAppleNotification.execute(body.payload);
    return c.json({ success: true as const });
  }

  async verifyEmail(c: Context, body: VerifyEmailBody) {
    const meta = await this.loginMetaWithClient(c, body.client_type, body.client_id);
    const result = await this.deps.verifyEmail.execute(
      { email: body.email, code: body.code },
      meta,
    );
    return this.loginJson(c, body.client_type, result);
  }

  async resendOtp(c: Context, body: ResendOtpBody) {
    await this.deps.resendOtp.execute(body.email);
    return c.json({
      success: true as const,
      data: {
        message: 'Jika email terdaftar dan belum diverifikasi, kode baru sudah dikirim.',
      },
    });
  }

  async refresh(c: Context, body: { refresh_token?: string } = {}) {
    if (body.refresh_token) {
      // Jalur body = app native. Browser (XSS threat) wajib cookie.
      this.assertNotBrowserBodyChannel(c);
    }
    const tokens =
      body.refresh_token !== undefined
        ? body.refresh_token
          ? [body.refresh_token]
          : []
        : this.cookieRefreshTokens(c);
    if (tokens.length === 0) {
      throw new UnauthorizedError('UNAUTHORIZED', 'Refresh token tidak ada');
    }

    const result = await this.refreshWithCandidates(tokens);

    if (body.refresh_token !== undefined) {
      // Klien mobile: kembalikan token rotasi via body juga
      return c.json({
        success: true as const,
        data: {
          access_token: result.accessToken,
          expires_in: result.expiresIn,
          refresh_token: result.refreshToken,
        },
      });
    }

    this.setRefreshCookie(c, result.refreshToken);
    return c.json({
      success: true as const,
      data: { access_token: result.accessToken, expires_in: result.expiresIn },
    });
  }

  async logout(c: Context, body: { refresh_token?: string } = {}) {
    if (body.refresh_token) {
      this.assertNotBrowserBodyChannel(c);
    }
    const tokens =
      body.refresh_token !== undefined
        ? body.refresh_token
          ? [body.refresh_token]
          : []
        : this.cookieRefreshTokens(c);
    for (const token of tokens) {
      await this.deps.logout.execute(token);
    }
    clearRefreshCookieVariants(c);
    return c.json({ success: true as const, data: null });
  }

  async logoutAll(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    await this.deps.logoutAll.execute(user.user_id);
    clearRefreshCookieVariants(c);
    return c.json({ success: true as const, data: null });
  }

  async forgot(c: Context, body: ForgotPasswordBody) {
    await this.deps.forgot.execute(body);
    // Response SAMA persis baik email terdaftar atau tidak - cegah enumeration
    return c.json({
      success: true as const,
      data: { message: 'Jika email terdaftar, kode reset telah dikirim' },
    });
  }

  async reset(c: Context, body: ResetPasswordBody) {
    const requestId = (c as Context<{ Variables: AppVariables }>).get('requestId');
    await this.deps.reset.execute(
      {
        token: body.token,
        email: body.email,
        code: body.code,
        newPassword: body.new_password,
      },
      requestId,
    );
    return c.json({ success: true as const, data: { message: 'Password berhasil direset' } });
  }

  async changePassword(c: Context, body: ChangePasswordBody) {
    // user_id SELALU dari token (bukan body) - user hanya bisa mengganti
    // password sendiri. Semua session di-revoke use case; client wajib
    // clear sesi lokal + redirect ke login.
    const typed = c as Context<{ Variables: AppVariables }>;
    const user = typed.get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = typed.get('requestId');

    await this.deps.changePassword.execute(
      { oldPassword: body.old_password, newPassword: body.new_password },
      user.user_id,
      requestId,
    );
    return c.json({
      success: true as const,
      data: { message: 'Password sudah berubah nih. Login lagi ya.' },
    });
  }

  async setPassword(c: Context, body: SetPasswordBody) {
    const typed = c as Context<{ Variables: AppVariables }>;
    const user = typed.get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const requestId = typed.get('requestId');

    const accessToken =
      body.provider === 'github'
        ? await this.resolveGithubAccessToken(body)
        : body.access_token;

    const result = await this.deps.setPassword.execute(
      {
        provider: body.provider,
        idToken: body.id_token,
        accessToken,
        newPassword: body.new_password,
      },
      user.user_id,
      requestId,
    );
    return c.json({
      success: true as const,
      data: { message: result.message, login_with: result.loginWith },
    });
  }

  async listProviders(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const view = await this.deps.listProviders.execute(user.user_id);
    return c.json({
      success: true as const,
      data: {
        providers: view.providers.map((p) => ({
          provider: p.provider,
          linked_at: p.linkedAt.toISOString(),
        })),
        has_password: view.hasPassword,
      },
    });
  }

  async linkGoogle(c: Context, body: GoogleLinkBody) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const identity = await this.deps.linkGoogle.execute(user.user_id, body.id_token);
    return c.json({
      success: true as const,
      data: {
        provider: 'google' as const,
        linked_at: identity.createdAt.toISOString(),
      },
    });
  }

  async unlinkGoogle(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    await this.deps.unlinkGoogle.execute(user.user_id);
    return c.json({
      success: true as const,
      data: { message: 'Akun Google berhasil dilepas.' },
    });
  }

  async linkGithub(c: Context, body: GithubLinkBody) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const accessToken = await this.resolveGithubAccessToken(body);
    const identity = await this.deps.linkGithub.execute(user.user_id, accessToken);
    return c.json({
      success: true as const,
      data: {
        provider: 'github' as const,
        linked_at: identity.createdAt.toISOString(),
      },
    });
  }

  async unlinkGithub(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    await this.deps.unlinkGithub.execute(user.user_id);
    return c.json({
      success: true as const,
      data: { message: 'Akun GitHub berhasil dilepas.' },
    });
  }

  async linkApple(c: Context, body: AppleLinkBody) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    const identity = await this.deps.linkApple.execute(user.user_id, body.identity_token);
    return c.json({
      success: true as const,
      data: {
        provider: 'apple' as const,
        linked_at: identity.createdAt.toISOString(),
      },
    });
  }

  async unlinkApple(c: Context) {
    const user = (c as Context<{ Variables: AppVariables }>).get('user');
    if (!user) throw new UnauthorizedError('UNAUTHORIZED', 'Token tidak disertakan');
    await this.deps.unlinkApple.execute(user.user_id);
    return c.json({
      success: true as const,
      data: { message: 'Akun Apple berhasil dilepas.' },
    });
  }

  private async resolveGithubAccessToken(body: {
    access_token?: string;
    code?: string;
    redirect_uri?: string;
    code_verifier?: string;
  }): Promise<string> {
    const direct = body.access_token?.trim();
    if (direct) return direct;
    return this.deps.githubCodeExchanger.exchange({
      code: body.code!.trim(),
      redirectUri: body.redirect_uri!.trim(),
      codeVerifier: body.code_verifier?.trim(),
    });
  }

  private loginMeta(c: Context) {
    return {
      deviceInfo: c.req.header('User-Agent'),
      ipAddress: c.req.header('x-forwarded-for') ?? c.req.header('cf-connecting-ip') ?? null,
    };
  }

  private async loginMetaWithClient(
    c: Context,
    clientType: 'web' | 'mobile',
    clientId?: string,
  ): Promise<LoginMeta> {
    const resolved = await this.deps.resolveFirstPartyClient.execute({
      clientId,
      clientType,
    });
    return {
      ...this.loginMeta(c),
      clientId: resolved.clientId,
      scopes: resolved.scopes,
    };
  }

  // Dua kanal refresh token: web via httpOnly cookie (XSS-safe),
  // mobile via response body (client simpan di Keychain/Keystore)
  private loginJson(c: Context, clientType: 'web' | 'mobile', result: LoginResult) {
    const user = {
      id: result.user.id,
      username: result.user.username,
      display_name: result.user.displayName,
      roles: result.user.roles,
      role: result.user.role,
      avatar_url: result.user.avatarUrl,
    };
    // Opsional: hanya muncul saat consent baru ditulis di jalur login ini.
    const requiresConsent = result.requiresConsent
      ? { requires_consent: true as const }
      : {};

    if (clientType === 'mobile') {
      return c.json({
        success: true as const,
        data: {
          access_token: result.accessToken,
          expires_in: result.expiresIn,
          refresh_token: result.refreshToken,
          ...requiresConsent,
          user,
        },
      });
    }

    this.setRefreshCookie(c, result.refreshToken);
    return c.json({
      success: true as const,
      data: {
        access_token: result.accessToken,
        expires_in: result.expiresIn,
        ...requiresConsent,
        user,
      },
    });
  }

  /**
   * Cookie header bisa berisi beberapa `refresh_token` (host-only lama +
   * Domain=.sambasku.com). Coba dari yang terakhir dulu (biasanya yang
   * baru di-Set-Cookie), lalu mundur.
   */
  private cookieRefreshTokens(c: Context): string[] {
    const values = getAllCookieValues(c.req.header('cookie') ?? null, REFRESH_TOKEN_COOKIE);
    return values.reverse();
  }

  private async refreshWithCandidates(tokens: string[]): Promise<RefreshResult> {
    let lastUnauthorized: UnauthorizedError | null = null;
    for (const token of tokens) {
      try {
        return await this.deps.refresh.execute(token);
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          lastUnauthorized = err;
          continue;
        }
        throw err;
      }
    }
    throw lastUnauthorized ?? new UnauthorizedError('UNAUTHORIZED', 'Refresh token tidak valid');
  }

  private setRefreshCookie(c: Context, token: string) {
    setRefreshTokenCookie(c, token);
  }
}
