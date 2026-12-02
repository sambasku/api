import { env } from '@/shared/config/env';
import type { AppleTokenVerifierPort } from '../application/ports/apple-token-verifier.port';
import { AppleTokenVerifier } from './apple-token-verifier';

/** Seam e2e: ganti `current` dengan mock setelah app di-import. */
export const appleTokenVerifierHolder: { current: AppleTokenVerifierPort } = {
  current: new AppleTokenVerifier(env.APPLE_CLIENT_ID),
};

export const appleTokenVerifier: AppleTokenVerifierPort = {
  verify: (identityToken) => appleTokenVerifierHolder.current.verify(identityToken),
  verifyServerNotification: (jws) => appleTokenVerifierHolder.current.verifyServerNotification(jws),
};