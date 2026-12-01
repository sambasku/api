export interface AppleProfileInput {
  givenName?: string | null;
  familyName?: string | null;
}

export interface AppleIdTokenClaims {
  sub: string;
  email: string | null;
  isPrivateEmail: boolean;
}

export interface AppleNotificationEvent {
  type: string;
  sub: string;
  email?: string | null;
  isPrivateEmail?: boolean;
  eventTime?: number;
}

export interface AppleTokenVerifierPort {
  verify(identityToken: string): Promise<AppleIdTokenClaims>;
  verifyServerNotification(jws: string): Promise<AppleNotificationEvent>;
}