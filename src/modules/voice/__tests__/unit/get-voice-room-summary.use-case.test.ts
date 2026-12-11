import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GetVoiceRoomSummaryUseCase } from '../../application/get-voice-room-summary.use-case';
import * as livekitRoom from '../../infrastructure/livekit-room-service';

vi.mock('@/shared/config/env', () => ({
  env: {
    LIVEKIT_URL: 'wss://voice.example.com',
    LIVEKIT_API_KEY: 'APItest',
    LIVEKIT_API_SECRET: 'secret',
    LIVEKIT_ROOM_NAME: 'sambasku-global',
  },
}));

vi.mock('../../infrastructure/livekit-room-service', async (importOriginal) => {
  const mod = await importOriginal<typeof livekitRoom>();
  return {
    ...mod,
    listVoiceRoomParticipantSnapshots: vi.fn(),
  };
});

describe('GetVoiceRoomSummaryUseCase', () => {
  const settingsRepo = {
    getByKeys: vi.fn(),
  };
  const userRepo = {
    findVoiceRoomCardsByIds: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    settingsRepo.getByKeys.mockResolvedValue([
      { key: 'voice.room_enabled', value: 'true' },
    ]);
  });

  it('voice disabled returns empty participants', async () => {
    settingsRepo.getByKeys.mockResolvedValue([
      { key: 'voice.room_enabled', value: 'false' },
    ]);
    const uc = new GetVoiceRoomSummaryUseCase(
      settingsRepo as never,
      userRepo as never,
    );
    const result = await uc.execute();
    expect(result.participantCount).toBe(0);
    expect(result.participants).toEqual([]);
    expect(result.voiceRoomEnabled).toBe(false);
  });

  it('merges LiveKit identities with user cards', async () => {
    vi.mocked(livekitRoom.listVoiceRoomParticipantSnapshots).mockResolvedValue([
      { identity: 'u1', name: 'LK Name' },
      { identity: 'u2', name: null },
    ]);
    userRepo.findVoiceRoomCardsByIds.mockResolvedValue([
      {
        id: 'u1',
        username: 'budi',
        displayName: 'Budi',
        avatarUrl: 'https://cdn.example/a.webp',
      },
    ]);
    const uc = new GetVoiceRoomSummaryUseCase(
      settingsRepo as never,
      userRepo as never,
    );
    const result = await uc.execute();
    expect(result.participantCount).toBe(2);
    expect(result.participants[0]).toMatchObject({
      userId: 'u1',
      username: 'budi',
      displayName: 'Budi',
      avatarUrl: 'https://cdn.example/a.webp',
    });
    expect(result.participants[1]?.username).toBeNull();
    expect(result.participants[1]?.displayName).toBe('u2');
  });
});