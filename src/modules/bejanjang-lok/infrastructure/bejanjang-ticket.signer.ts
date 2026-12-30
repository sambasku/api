import { importPKCS8, SignJWT } from 'jose';
import type {
  BejanjangTicketClaims,
  BejanjangTicketSignerPort,
} from '../application/ports/bejanjang-ticket-signer.port';

export const BEJANJANG_TICKET_AUDIENCE = 'sambasku-relay';
export const BEJANJANG_TICKET_TTL_SECONDS = 60;

/** Tiket game RS256. Audience beda dari access token supaya tidak saling dipakai. */
export class BejanjangTicketSigner implements BejanjangTicketSignerPort {
  private privateKeyPromise?: Promise<CryptoKey>;

  constructor(private readonly privateKeyPem: string) {}

  private privateKey(): Promise<CryptoKey> {
    this.privateKeyPromise ??= importPKCS8(this.privateKeyPem, 'RS256');
    return this.privateKeyPromise;
  }

  async sign(claims: BejanjangTicketClaims): Promise<string> {
    return new SignJWT({
      guest: claims.guest,
      ...(claims.name ? { name: claims.name } : {}),
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(claims.sub)
      .setAudience(BEJANJANG_TICKET_AUDIENCE)
      .setJti(crypto.randomUUID())
      .setIssuedAt()
      .setExpirationTime(`${BEJANJANG_TICKET_TTL_SECONDS}s`)
      .sign(await this.privateKey());
  }
}
