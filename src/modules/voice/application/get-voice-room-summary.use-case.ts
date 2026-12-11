import { env } from '@/shared/config/env';
import type { AppSettingsRepository } from '@/modules/legal/domain/repositories/app-settings.repository';
import type { UserRepository } from '@/modules/auth/domain/repositories/user.repository';
import { VOICE_ROOM_ENABLED_KEY } from '@/modules/chat/application/use-cases/chat.use-cases';
import {
  listVoiceRoomParticipantSnapshots,
  VOICE_ROOM_MAX_PARTICIPANTS,
} from '../infrastructure/livekit-room-service';

export interface VoiceRoomSummaryParticipant {
  userId: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface VoiceRoomSummary {
  room: string;
  participantCount: number;
  voiceRoomEnabled: boolean;
  participants: VoiceRoomSummaryParticipant[];
}

function shortId(id: string): string {
  const trimmed = id.trim();
  if (trimmed.length <= 8) return trimmed;
  return `user-${trimmed.slice(0, 8)}`;
}

export class GetVoiceRoomSummaryUseCase {
  constructor(
    private readonly settingsRepo: AppSettingsRepository,
    private readonly userRepo: UserRepository,
  ) {}

  async execute(): Promise<VoiceRoomSummary> {
    const rows = await this.settingsRepo.getByKeys([VOICE_ROOM_ENABLED_KEY]);
    const raw = rows.find((r) => r.key === VOICE_ROOM_ENABLED_KEY)?.value;
    const voiceRoomEnabled = raw === 'true';
    const room = (env.LIVEKIT_ROOM_NAME?.trim() || 'sambasku-global').trim();

    if (!voiceRoomEnabled) {
      return {
        room,
        participantCount: 0,
        voiceRoomEnabled: false,
        participants: [],
      };
    }

    const url = env.LIVEKIT_URL?.trim();
    const apiKey = env.LIVEKIT_API_KEY?.trim();
    const apiSecret = env.LIVEKIT_API_SECRET?.trim();
    if (!url || !apiKey || !apiSecret) {
      return {
        room,
        participantCount: 0,
        voiceRoomEnabled: true,
        participants: [],
      };
    }

    try {
      const snapshots = await listVoiceRoomParticipantSnapshots({
        wsUrl: url,
        apiKey,
        apiSecret,
        room,
      });
      const capped = snapshots.slice(0, VOICE_ROOM_MAX_PARTICIPANTS);
      const ids = capped.map((p) => p.identity);
      let cards: Awaited<ReturnType<UserRepository['findVoiceRoomCardsByIds']>> =
        [];
      try {
        cards = await this.userRepo.findVoiceRoomCardsByIds(ids);
      } catch {
        cards = [];
      }
      const cardById = new Map(cards.map((c) => [c.id, c]));

      const participants: VoiceRoomSummaryParticipant[] = capped.map((lk) => {
        const card = cardById.get(lk.identity);
        const lkName = lk.name?.trim() ?? '';
        const displayName =
          card?.displayName?.trim() ||
          (lkName.length > 0 ? lkName : shortId(lk.identity));
        return {
          userId: lk.identity,
          username: card?.username ?? null,
          displayName,
          avatarUrl: card?.avatarUrl ?? null,
        };
      });

      return {
        room,
        participantCount: participants.length,
        voiceRoomEnabled: true,
        participants,
      };
    } catch {
      return {
        room,
        participantCount: 0,
        voiceRoomEnabled: true,
        participants: [],
      };
    }
  }
}