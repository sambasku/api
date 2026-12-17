import { describe, expect, it } from 'vitest';
import {
  chatBodySnippet,
  decodeChatSearchCursor,
  encodeChatSearchCursor,
  escapeChatLike,
} from '../../application/utils/chat-search-helpers';

describe('chat-search-helpers', () => {
  it('escapeChatLike escapes % _ \\', () => {
    expect(escapeChatLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
  });

  it('chatBodySnippet returns full short body', () => {
    expect(chatBodySnippet('halo dunia', 'halo')).toBe('halo dunia');
  });

  it('chatBodySnippet windows around match', () => {
    const body = `${'x'.repeat(80)}kata kunci${'y'.repeat(80)}`;
    const snip = chatBodySnippet(body, 'kata');
    expect(snip).toContain('kata kunci');
    expect(snip.startsWith('...')).toBe(true);
    expect(snip.length).toBeLessThanOrEqual(126);
  });

  it('cursor round-trip', () => {
    const at = new Date('2026-03-17T12:00:00.000Z');
    const id = '01CHATSEARCH000000000000001';
    const cur = encodeChatSearchCursor(at, id);
    expect(decodeChatSearchCursor(cur)).toEqual({ createdAt: at, id });
  });

  it('decodeChatSearchCursor rejects garbage', () => {
    expect(decodeChatSearchCursor('bukan-cursor')).toBeNull();
  });
});
