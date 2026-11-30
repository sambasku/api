import type { ChatMessage } from '../domain/entities/chat-message.entity';

/** Payload mirror Supabase - tanpa audio_path / audio_sha. */
export interface ChatMirrorPayload {
  id: string;
  channel: string;
  user_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  is_verifier: boolean;
  is_sponsor: boolean;
  sponsor_tier: string | null;
  displayed_role_badge: string | null;
  kind: string;
  body: string | null;
  sticker_id: string | null;
  audio_url: string | null;
  duration_ms: number | null;
  reply_to_id: string | null;
  reply_snippet: string | null;
  reply_username: string | null;
  edited_at: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
}

export function toMirrorPayload(msg: ChatMessage): ChatMirrorPayload {
  return {
    id: msg.id,
    channel: msg.channel,
    user_id: msg.userId,
    username: msg.username,
    display_name: msg.displayName,
    avatar_url: msg.avatarUrl,
    is_verifier: msg.isVerifier,
    is_sponsor: msg.isSponsor,
    sponsor_tier: msg.sponsorTier,
    displayed_role_badge: msg.displayedRoleBadge,
    kind: msg.kind,
    body: msg.body,
    sticker_id: msg.stickerId,
    audio_url: msg.audioUrl,
    duration_ms: msg.durationMs,
    reply_to_id: msg.replyToId,
    reply_snippet: msg.replySnippet,
    reply_username: msg.replyUsername,
    edited_at: msg.editedAt?.toISOString() ?? null,
    deleted_at: msg.deletedAt?.toISOString() ?? null,
    deleted_by: msg.deletedBy,
    created_at: msg.createdAt.toISOString(),
  };
}
