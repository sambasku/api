/**
 * LiveKit RoomService (Twirp HTTP) - kapasitas + health gate sebelum mint JWT.
 *
 * Homelab sering down: semua panggilan punya timeout ketat. Gagal reach →
 * lempar ServiceUnavailable (jangan mint token ke server mati).
 */
import {
  ConflictError,
  ServiceUnavailableError,
} from '@/shared/errors/app-error';
import {
  mintLivekitServerToken,
  parseVoiceDeviceMetadata,
} from './livekit-token';

/** Soft + CreateRoom hard ceiling. Jangan naikkan tanpa kapasitas SFU. */
export const VOICE_ROOM_MAX_PARTICIPANTS = 15;

/** Timeout Twirp ke homelab - lebih baik gagal cepat daripada hang Worker. */
const LIVEKIT_HTTP_TIMEOUT_MS = 3_000;

export interface LivekitRoomGateInput {
  wsUrl: string;
  apiKey: string;
  apiSecret: string;
  room: string;
  identity: string;
  /** X-Device-Id - tolak mint bila identity sudah di room dari device lain. */
  deviceId: string;
  maxParticipants?: number;
}

export function livekitHttpBase(wsUrl: string): string {
  return wsUrl
    .trim()
    .replace(/^wss:/i, 'https:')
    .replace(/^ws:/i, 'http:')
    .replace(/\/$/, '');
}

async function twirp<T>(
  base: string,
  method: string,
  body: Record<string, unknown>,
  bearer: string,
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LIVEKIT_HTTP_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/twirp/livekit.RoomService/${method}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    if (text) {
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        throw new ServiceUnavailableError(
          'VOICE_UNAVAILABLE',
          'Voice server balas tidak valid. Coba lagi nanti ya.',
        );
      }
    }
    if (!res.ok) {
      const msg =
        typeof json.msg === 'string'
          ? json.msg
          : typeof json.message === 'string'
            ? json.message
            : `LiveKit ${method} HTTP ${res.status}`;
      // room not found → biarkan caller treat sebagai kosong
      if (
        res.status === 404 ||
        /not found|does not exist|roomdoesnotexist/i.test(msg)
      ) {
        const err = new Error(msg) as Error & { code?: string };
        err.code = 'ROOM_NOT_FOUND';
        throw err;
      }
      throw new ServiceUnavailableError(
        'VOICE_UNAVAILABLE',
        'Voice server lagi bermasalah. Coba lagi nanti ya.',
      );
    }
    return json as T;
  } catch (e) {
    if (e instanceof ServiceUnavailableError) throw e;
    if (e instanceof Error && (e as { code?: string }).code === 'ROOM_NOT_FOUND') {
      throw e;
    }
    // Abort / network / DNS
    throw new ServiceUnavailableError(
      'VOICE_UNAVAILABLE',
      'Voice server tidak terjangkau. Coba lagi nanti ya.',
    );
  } finally {
    clearTimeout(timer);
  }
}

interface LivekitTrackInfo {
  sid?: string;
  type?: string | number;
  source?: string | number;
  muted?: boolean;
}

interface ListParticipantsResponse {
  participants?: Array<{
    identity?: string;
    name?: string;
    metadata?: string;
    tracks?: LivekitTrackInfo[];
  }>;
}

export interface VoiceRoomLivekitParticipant {
  identity: string;
  name: string | null;
}

export interface LivekitModerateInput {
  wsUrl: string;
  apiKey: string;
  apiSecret: string;
  room: string;
}

async function roomServiceBearer(
  input: LivekitModerateInput,
): Promise<{ base: string; bearer: string }> {
  const base = livekitHttpBase(input.wsUrl);
  if (!base.startsWith('http')) {
    throw new ServiceUnavailableError(
      'VOICE_UNAVAILABLE',
      'URL voice server tidak valid.',
    );
  }
  const bearer = await mintLivekitServerToken({
    apiKey: input.apiKey,
    apiSecret: input.apiSecret,
    room: input.room,
    ttlSec: 60,
  });
  return { base, bearer };
}

function isAudioMicrophoneTrack(track: LivekitTrackInfo): boolean {
  const type = track.type;
  const source = track.source;
  const isAudio =
    type === 'AUDIO' ||
    type === 'audio' ||
    type === 0 ||
    type === '0';
  const isMic =
    source == null ||
    source === 'MICROPHONE' ||
    source === 'microphone' ||
    source === 2 ||
    source === '2' ||
    source === 'SOURCE_UNKNOWN' ||
    source === 0 ||
    source === '0';
  return Boolean(track.sid) && isAudio && isMic;
}

export type LivekitRoomReadInput = Pick<
  LivekitRoomGateInput,
  'wsUrl' | 'apiKey' | 'apiSecret' | 'room'
>;

/** Daftar peserta di room (read-only, tanpa CreateRoom). */
export async function listVoiceRoomParticipantSnapshots(
  input: LivekitRoomReadInput,
): Promise<VoiceRoomLivekitParticipant[]> {
  const base = livekitHttpBase(input.wsUrl);
  if (!base.startsWith('http')) {
    throw new ServiceUnavailableError(
      'VOICE_UNAVAILABLE',
      'URL voice server tidak valid.',
    );
  }

  const bearer = await mintLivekitServerToken({
    apiKey: input.apiKey,
    apiSecret: input.apiSecret,
    room: input.room,
    ttlSec: 60,
  });

  try {
    const listed = await twirp<ListParticipantsResponse>(
      base,
      'ListParticipants',
      { room: input.room },
      bearer,
    );
    const seen = new Set<string>();
    const out: VoiceRoomLivekitParticipant[] = [];
    for (const p of listed.participants ?? []) {
      const identity = p.identity?.trim() ?? '';
      if (!identity || seen.has(identity)) continue;
      seen.add(identity);
      const rawName = p.name?.trim() ?? '';
      out.push({
        identity,
        name: rawName.length > 0 ? rawName : null,
      });
    }
    return out;
  } catch (e) {
    if (e instanceof Error && (e as { code?: string }).code === 'ROOM_NOT_FOUND') {
      return [];
    }
    if (e instanceof ServiceUnavailableError) throw e;
    throw new ServiceUnavailableError(
      'VOICE_UNAVAILABLE',
      'Voice server tidak terjangkau. Coba lagi nanti ya.',
    );
  }
}

/** Hitung peserta di room (read-only, tanpa CreateRoom). */
export async function listVoiceRoomParticipantCount(
  input: LivekitRoomReadInput,
): Promise<number> {
  const snapshots = await listVoiceRoomParticipantSnapshots(input);
  return snapshots.length;
}

/**
 * Pastikan room ada (max peserta) + tolak mint jika penuh
 * (kecuali identity sudah di dalam - remint reconnect).
 */
export async function assertVoiceRoomJoinAllowed(
  input: LivekitRoomGateInput,
): Promise<void> {
  const max = input.maxParticipants ?? VOICE_ROOM_MAX_PARTICIPANTS;
  const base = livekitHttpBase(input.wsUrl);
  if (!base.startsWith('http')) {
    throw new ServiceUnavailableError(
      'VOICE_UNAVAILABLE',
      'URL voice server tidak valid.',
    );
  }

  const bearer = await mintLivekitServerToken({
    apiKey: input.apiKey,
    apiSecret: input.apiSecret,
    room: input.room,
    ttlSec: 60,
  });

  // CreateRoom idempotent: set max_participants untuk room baru.
  try {
    await twirp(base, 'CreateRoom', {
      name: input.room,
      max_participants: max,
      empty_timeout: 300,
    }, bearer);
  } catch (e) {
    // Create gagal keras (bukan not-found) → server bermasalah
    if (e instanceof ServiceUnavailableError) throw e;
  }

  let participants: Array<{ identity?: string; metadata?: string }> = [];
  try {
    const listed = await twirp<ListParticipantsResponse>(
      base,
      'ListParticipants',
      { room: input.room },
      bearer,
    );
    participants = listed.participants ?? [];
  } catch (e) {
    if (e instanceof Error && (e as { code?: string }).code === 'ROOM_NOT_FOUND') {
      participants = [];
    } else if (e instanceof ServiceUnavailableError) {
      throw e;
    } else {
      throw new ServiceUnavailableError(
        'VOICE_UNAVAILABLE',
        'Voice server tidak terjangkau. Coba lagi nanti ya.',
      );
    }
  }

  const existing = participants.find((p) => p.identity === input.identity);
  if (existing) {
    const seatedDevice = parseVoiceDeviceMetadata(existing.metadata);
    // Legacy (tanpa metadata): izinkan remint sekali supaya device aktif
    // bisa menstempel deviceId. Setelah itu device lain ditolak.
    if (seatedDevice && seatedDevice !== input.deviceId) {
      throw new ConflictError(
        'VOICE_ALREADY_JOINED',
        'Akun ini sudah gabung voice di device lain. Keluar dulu di device itu ya.',
        { deviceId: seatedDevice },
      );
    }
  } else if (participants.length >= max) {
    throw new ConflictError(
      'VOICE_ROOM_FULL',
      `Voice room penuh (maks ${max} orang). Coba lagi nanti ya.`,
      { max, count: participants.length },
    );
  }
}

/** Kick: RemoveParticipant. Token ikut dicabut (LiveKit). */
export async function removeVoiceParticipant(
  input: LivekitModerateInput & { identity: string },
): Promise<void> {
  const { base, bearer } = await roomServiceBearer(input);
  try {
    await twirp(
      base,
      'RemoveParticipant',
      { room: input.room, identity: input.identity },
      bearer,
    );
  } catch (e) {
    // Sudah keluar / tidak ada: tetap OK untuk kick + deny remint.
    if (e instanceof Error && (e as { code?: string }).code === 'ROOM_NOT_FOUND') {
      return;
    }
    const msg = e instanceof Error ? e.message : '';
    if (/not found|does not exist|participant/i.test(msg)) return;
    if (e instanceof ServiceUnavailableError) throw e;
    throw new ServiceUnavailableError(
      'VOICE_UNAVAILABLE',
      'Voice server lagi bermasalah. Coba lagi nanti ya.',
    );
  }
}

/**
 * Mute mic: ListParticipants → MutePublishedTrack untuk tiap track audio/mic.
 * return jumlah track yang di-mute.
 */
export async function muteVoiceParticipantMic(
  input: LivekitModerateInput & { identity: string },
): Promise<{ mutedCount: number }> {
  const { base, bearer } = await roomServiceBearer(input);

  let participants: NonNullable<ListParticipantsResponse['participants']> = [];
  try {
    const listed = await twirp<ListParticipantsResponse>(
      base,
      'ListParticipants',
      { room: input.room },
      bearer,
    );
    participants = listed.participants ?? [];
  } catch (e) {
    if (e instanceof Error && (e as { code?: string }).code === 'ROOM_NOT_FOUND') {
      return { mutedCount: 0 };
    }
    if (e instanceof ServiceUnavailableError) throw e;
    throw new ServiceUnavailableError(
      'VOICE_UNAVAILABLE',
      'Voice server tidak terjangkau. Coba lagi nanti ya.',
    );
  }

  const target = participants.find((p) => p.identity === input.identity);
  if (!target) {
    return { mutedCount: 0 };
  }

  const tracks = (target.tracks ?? []).filter(isAudioMicrophoneTrack);
  let mutedCount = 0;
  for (const track of tracks) {
    await twirp(
      base,
      'MutePublishedTrack',
      {
        room: input.room,
        identity: input.identity,
        track_sid: track.sid,
        muted: true,
      },
      bearer,
    );
    mutedCount += 1;
  }
  return { mutedCount };
}
