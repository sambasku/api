/**
 * Tukar authorization_code Apple + revoke token (Guideline 5.1.1(v)).
 * Kosong konfigurasi = isConfigured() false; hapus akun tetap jalan tanpa revoke.
 */
export interface AppleTokenClientPort {
  isConfigured(): boolean;
  /** Tukar code → refresh/access token, lalu revoke di Apple. */
  revokeWithAuthorizationCode(authorizationCode: string): Promise<void>;
}
