import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/shared/errors/app-error';
import { ModerateVoiceUseCase } from '../../application/moderate-voice.use-case';

vi.mock('@/shared/config/env', () => ({
  env: {
    LIVEKIT_URL: 'wss://voice.example.com',
    LIVEKIT_API_KEY: 'APItest',
    LIVEKIT_API_SECRET: 'secret',
    LIVEKIT_ROOM_NAME: 'sambasku-global',
  },
}));

const ACTOR = '01ACTORVOICE00000000000001';
const TARGET = '01TARGETVOICE0000000000001';

describe('ModerateVoiceUseCase', () => {
  const userRepo = { findById: vi.fn() };
  const kickDenials = { upsertDenial: vi.fn() };
  const removeParticipant = vi.fn();
  const muteMic = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    kickDenials.upsertDenial.mockResolvedValue({
      deniedUntil: new Date('2026-12-03T14:15:00Z'),
    });
    removeParticipant.mockResolvedValue(undefined);
    muteMic.mockResolvedValue({ mutedCount: 1 });
    userRepo.findById.mockResolvedValue({
      id: TARGET,
      roles: ['contributor'],
      deletedAt: null,
    });
  });

  function uc() {
    return new ModerateVoiceUseCase(
      userRepo as never,
      kickDenials as never,
      removeParticipant,
      muteMic,
    );
  }

  it('user biasa → 403', async () => {
    await expect(
      uc().execute({
        actorId: ACTOR,
        actorRoles: ['contributor'],
        identity: TARGET,
        action: 'kick',
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('self → 400', async () => {
    await expect(
      uc().execute({
        actorId: ACTOR,
        actorRoles: ['reviewer'],
        identity: ACTOR,
        action: 'kick',
      }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('sesama moderator → 403', async () => {
    userRepo.findById.mockResolvedValue({
      id: TARGET,
      roles: ['admin'],
      deletedAt: null,
    });
    await expect(
      uc().execute({
        actorId: ACTOR,
        actorRoles: ['reviewer'],
        identity: TARGET,
        action: 'mute',
      }),
    ).rejects.toMatchObject({ errorCode: 'CANNOT_MODERATE_MODERATOR' });
  });

  it('target hilang → 404', async () => {
    userRepo.findById.mockResolvedValue(null);
    await expect(
      uc().execute({
        actorId: ACTOR,
        actorRoles: ['admin'],
        identity: TARGET,
        action: 'kick',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('kick → remove + deny TTL', async () => {
    const result = await uc().execute({
      actorId: ACTOR,
      actorRoles: ['reviewer'],
      identity: TARGET,
      action: 'kick',
    });
    expect(removeParticipant).toHaveBeenCalledWith(
      expect.objectContaining({ identity: TARGET, room: 'sambasku-global' }),
    );
    expect(kickDenials.upsertDenial).toHaveBeenCalledWith(TARGET, ACTOR);
    expect(result.action).toBe('kick');
    expect(result.deniedUntil).toBe('2026-12-03T14:15:00.000Z');
  });

  it('mute → MutePublishedTrack count', async () => {
    const result = await uc().execute({
      actorId: ACTOR,
      actorRoles: ['admin'],
      identity: TARGET,
      action: 'mute',
    });
    expect(muteMic).toHaveBeenCalled();
    expect(result.mutedCount).toBe(1);
    expect(kickDenials.upsertDenial).not.toHaveBeenCalled();
  });

  it('mute tanpa track → 409', async () => {
    muteMic.mockResolvedValue({ mutedCount: 0 });
    await expect(
      uc().execute({
        actorId: ACTOR,
        actorRoles: ['root'],
        identity: TARGET,
        action: 'mute',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
