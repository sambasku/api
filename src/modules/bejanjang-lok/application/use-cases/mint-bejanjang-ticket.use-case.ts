import { ServiceUnavailableError } from '@/shared/errors/app-error';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import type { BejanjangTicketSignerPort } from '../ports/bejanjang-ticket-signer.port';
import { BEJANJANG_TICKET_TTL_SECONDS } from '../../infrastructure/bejanjang-ticket.signer';

const NAME_MAX = 24;

export interface MintBejanjangTicketResult {
  ticket: string;
  relayUrl: string;
  expiresIn: number;
}

export class MintBejanjangTicketUseCase {
  constructor(
    private readonly users: Pick<UserRepository, 'findById'>,
    private readonly signer: BejanjangTicketSignerPort,
    private readonly relayUrl: string,
    private readonly newGuestId: () => string = () => crypto.randomUUID(),
  ) {}

  async execute(userId: string | null): Promise<MintBejanjangTicketResult> {
    const relayUrl = this.relayUrl.trim();
    if (!relayUrl) {
      throw new ServiceUnavailableError(
        'BEJANJANG_RELAY_UNAVAILABLE',
        'Kota online belum siap. Kamu tetap bisa main sendiri.',
      );
    }

    if (!userId) {
      const ticket = await this.signer.sign({
        sub: this.newGuestId(),
        guest: true,
      });
      return { ticket, relayUrl, expiresIn: BEJANJANG_TICKET_TTL_SECONDS };
    }

    const user = await this.users.findById(userId);
    const raw = user?.displayName?.trim() || user?.username?.trim() || 'Pemain';
    const name = raw.slice(0, NAME_MAX);
    const ticket = await this.signer.sign({
      sub: userId,
      guest: false,
      name,
    });
    return { ticket, relayUrl, expiresIn: BEJANJANG_TICKET_TTL_SECONDS };
  }
}
