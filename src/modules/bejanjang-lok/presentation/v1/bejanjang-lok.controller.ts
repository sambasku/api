import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import type { MintBejanjangTicketUseCase } from '../../application/use-cases/mint-bejanjang-ticket.use-case';

export class BejanjangLokController {
  constructor(private readonly mintTicket: MintBejanjangTicketUseCase) {}

  ticket(c: Context<{ Variables: AppVariables }>) {
    const userId = c.get('user')?.user_id ?? null;
    return this.mintTicket.execute(userId).then((data) =>
      c.json(
        {
          success: true as const,
          data: {
            ticket: data.ticket,
            relay_url: data.relayUrl,
            expires_in: data.expiresIn,
          },
        },
        200,
      ),
    );
  }
}
