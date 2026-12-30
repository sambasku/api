import { describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableError } from '@/shared/errors/app-error';
import { MintBejanjangTicketUseCase } from '../../application/use-cases/mint-bejanjang-ticket.use-case';

describe('MintBejanjangTicketUseCase', () => {
  const signer = { sign: vi.fn() };
  const users = { findById: vi.fn() };

  it('menolak kalau URL relay kosong', async () => {
    const uc = new MintBejanjangTicketUseCase(users, signer, '  ');
    await expect(uc.execute(null)).rejects.toBeInstanceOf(ServiceUnavailableError);
    expect(signer.sign).not.toHaveBeenCalled();
  });

  it('tamu tanpa id pabrik tetap dapat sub', async () => {
    signer.sign.mockResolvedValue('tiket-tamu');
    const uc = new MintBejanjangTicketUseCase(users, signer, 'wss://relay.example');
    await uc.execute(null);
    expect(signer.sign).toHaveBeenCalledWith({
      sub: expect.any(String),
      guest: true,
    });
  });

  it('tamu dapat tiket tanpa nama', async () => {
    signer.sign.mockResolvedValue('tiket-tamu');
    const uc = new MintBejanjangTicketUseCase(
      users,
      signer,
      'wss://relay.example',
      () => 'guest-1',
    );
    const result = await uc.execute(null);
    expect(result).toEqual({
      ticket: 'tiket-tamu',
      relayUrl: 'wss://relay.example',
      expiresIn: 60,
    });
    expect(signer.sign).toHaveBeenCalledWith({ sub: 'guest-1', guest: true });
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('login memakai nama tampilan, dipotong 24 karakter', async () => {
    signer.sign.mockResolvedValue('tiket-login');
    users.findById.mockResolvedValue({
      displayName: '  Nama Yang Sangat Panjang Sekali  ',
      username: 'siti',
    });
    const uc = new MintBejanjangTicketUseCase(users, signer, 'wss://relay.example');
    await uc.execute('u1');
    expect(signer.sign).toHaveBeenCalledWith({
      sub: 'u1',
      guest: false,
      name: 'Nama Yang Sangat Panjang',
    });
  });

  it('login tanpa profil memakai Pemain', async () => {
    signer.sign.mockResolvedValue('tiket-login');
    users.findById.mockResolvedValue(null);
    const uc = new MintBejanjangTicketUseCase(users, signer, 'wss://relay.example');
    await uc.execute('u-hilang');
    expect(signer.sign).toHaveBeenCalledWith({
      sub: 'u-hilang',
      guest: false,
      name: 'Pemain',
    });
  });

  it('nama tampilan kosong jatuh ke username', async () => {
    signer.sign.mockResolvedValue('tiket-login');
    users.findById.mockResolvedValue({ displayName: '   ', username: 'budi' });
    const uc = new MintBejanjangTicketUseCase(users, signer, 'wss://relay.example');
    await uc.execute('u2');
    expect(signer.sign).toHaveBeenCalledWith({
      sub: 'u2',
      guest: false,
      name: 'budi',
    });
  });
});
