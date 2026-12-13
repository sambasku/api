import { env } from '@/shared/config/env';
import { logger } from '@/shared/logging/logger';
import type { ChatMessage } from '../domain/entities/chat-message.entity';
import { toMirrorPayload } from './chat-mirror-payload';

export type { ChatMirrorPayload } from './chat-mirror-payload';
export { toMirrorPayload } from './chat-mirror-payload';

export interface ChatSupabaseMirror {
  upsert(message: ChatMessage): Promise<void>;
  patch(message: ChatMessage): Promise<void>;
  /** Setelah tombstone: kutipan balasan yang memuat teks asli ikut ditutup. */
  patchReplySnippets(messageId: string, snippet: string): Promise<void>;
  /** Denorm ringkasan reaksi untuk Realtime (#456). */
  patchReactionSummary(
    messageId: string,
    summary: {
      counts_by_kind: Partial<Record<string, number>>;
      total: number;
    },
  ): Promise<void>;
}

let skipLogged = false;

function mirrorConfig(): { base: string; key: string } | null {
  const base = env.SUPABASE_URL?.replace(/\/$/, '');
  const key = env.SUPABASE_SECRET_KEY;
  if (!base || !key) {
    if (!skipLogged) {
      skipLogged = true;
      logger.warn(
        { hasUrl: Boolean(base), hasKey: Boolean(key) },
        'chat supabase mirror skipped: SUPABASE_URL / SUPABASE_SECRET_KEY missing',
      );
    }
    return null;
  }
  return { base, key };
}

async function postgrest(
  method: 'POST' | 'PATCH',
  pathAndQuery: string,
  body: unknown,
  prefer: string,
): Promise<void> {
  const cfg = mirrorConfig();
  if (!cfg) return;

  const url = `${cfg.base}/rest/v1/${pathAndQuery}`;
  try {
    const res = await fetch(url, {
      method,
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        Prefer: prefer,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      logger.warn(
        { status: res.status, body: text.slice(0, 300), method, pathAndQuery },
        'chat supabase mirror failed',
      );
    }
  } catch (err) {
    logger.warn({ err, method, pathAndQuery }, 'chat supabase mirror error');
  }
}

export class ChatSupabaseMirrorService implements ChatSupabaseMirror {
  async upsert(message: ChatMessage): Promise<void> {
    await postgrest(
      'POST',
      'chat_messages?on_conflict=id',
      toMirrorPayload(message),
      'resolution=merge-duplicates,return=minimal',
    );
  }

  async patch(message: ChatMessage): Promise<void> {
    const payload = toMirrorPayload(message);
    // Jangan timpa created_at saat edit/tombstone.
    const { created_at: _c, id: _id, ...patch } = payload;
    await postgrest(
      'PATCH',
      `chat_messages?id=eq.${encodeURIComponent(message.id)}`,
      patch,
      'return=minimal',
    );
  }

  async patchReplySnippets(messageId: string, snippet: string): Promise<void> {
    await postgrest(
      'PATCH',
      `chat_messages?reply_to_id=eq.${encodeURIComponent(messageId)}`,
      { reply_snippet: snippet },
      'return=minimal',
    );
  }

  async patchReactionSummary(
    messageId: string,
    summary: {
      counts_by_kind: Partial<Record<string, number>>;
      total: number;
    },
  ): Promise<void> {
    await postgrest(
      'PATCH',
      `chat_messages?id=eq.${encodeURIComponent(messageId)}`,
      { reaction_summary: summary },
      'return=minimal',
    );
  }
}
