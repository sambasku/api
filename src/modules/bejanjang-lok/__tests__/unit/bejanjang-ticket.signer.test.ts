import { readFileSync } from 'node:fs';
import { importSPKI, jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';
import {
  BEJANJANG_TICKET_AUDIENCE,
  BejanjangTicketSigner,
} from '../../infrastructure/bejanjang-ticket.signer';

function pemFromEnvTest(name: 'JWT_PRIVATE_KEY' | 'JWT_PUBLIC_KEY'): string {
  const raw = readFileSync(new URL('../../../../../.env.test', import.meta.url), 'utf8');
  const match = raw.match(new RegExp(`${name}="([\\s\\S]*?)"`));
  if (!match) throw new Error(`${name} tidak ada di .env.test`);
  return match[1];
}

describe('BejanjangTicketSigner', () => {
  it('menandatangani tiket RS256 dengan audience relay', async () => {
    const signer = new BejanjangTicketSigner(pemFromEnvTest('JWT_PRIVATE_KEY'));
    const token = await signer.sign({ sub: 'u1', guest: false, name: 'Siti' });
    const key = await importSPKI(pemFromEnvTest('JWT_PUBLIC_KEY'), 'RS256');
    const { payload } = await jwtVerify(token, key, {
      audience: BEJANJANG_TICKET_AUDIENCE,
    });
    expect(payload.sub).toBe('u1');
    expect(payload.guest).toBe(false);
    expect(payload.name).toBe('Siti');
    expect(payload.jti).toEqual(expect.any(String));
    expect(String(payload.jti).length).toBeGreaterThan(8);
  });

  it('tiket tamu tidak membawa nama', async () => {
    const signer = new BejanjangTicketSigner(pemFromEnvTest('JWT_PRIVATE_KEY'));
    const token = await signer.sign({ sub: 'g1', guest: true });
    const key = await importSPKI(pemFromEnvTest('JWT_PUBLIC_KEY'), 'RS256');
    const { payload } = await jwtVerify(token, key, {
      audience: BEJANJANG_TICKET_AUDIENCE,
    });
    expect(payload.guest).toBe(true);
    expect(payload.name).toBeUndefined();
    expect(payload.jti).toEqual(expect.any(String));
  });
});
