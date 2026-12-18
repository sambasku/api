import { describe, expect, it, vi } from 'vitest';
import { BadRequestError, ValidationError } from '@/shared/errors/app-error';
import type { PronunciationStoragePort } from '@/modules/word/application/ports/pronunciation-storage.port';
import {
  CreateChatMessageUseCase,
  CreateChatVoiceNoteUseCase,
  DeleteChatMessageUseCase,
  EditChatMessageUseCase,
  GetChatCapabilitiesUseCase,
  GetChatModerationSnapshotUseCase,
  ListChatRevisionsUseCase,
} from '../../application/use-cases/chat.use-cases';
import type { ChatMessage } from '../../domain/entities/chat-message.entity';
import type { ChatRepository } from '../../domain/repositories/chat.repository';
import { toMirrorPayload } from '../../infrastructure/chat-mirror-payload';
import type { ChatSupabaseMirror } from '../../infrastructure/chat-supabase-mirror';

vi.mock('@/modules/word/application/utils/assert-can-contribute', () => ({
  assertCanContribute: vi.fn(async () => undefined),
}));

vi.mock('@/shared/moderation/assert-ugc-text-quality', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/moderation/assert-ugc-text-quality')>();
  return {
    ...actual,
    assertUgcTextQuality: vi.fn((text: string) => text),
  };
});

vi.mock(
  '@/modules/comment-blocklist/application/utils/apply-blocklist-filter',
  () => ({
    applyBlocklistFilter: vi.fn((text: string) => text),
  }),
);

const ACTOR = '01ACTORCHAT000000000000000';
const MSG_ID = '01CHATMSG00000000000000001';
const VOICE_MSG_ID = '01CHATVOICE000000000000001';

/** Minimal valid WAV (RIFF....WAVE) for magic-byte check. */
function makeWavBytes(size = 64): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes[0] = 0x52;
  bytes[1] = 0x49;
  bytes[2] = 0x46;
  bytes[3] = 0x46;
  bytes[8] = 0x57;
  bytes[9] = 0x41;
  bytes[10] = 0x56;
  bytes[11] = 0x45;
  return bytes;
}

function makeStorage(
  overrides: Partial<PronunciationStoragePort> = {},
): PronunciationStoragePort {
  return {
    providerName: 'github',
    upload: vi.fn().mockResolvedValue({
      path: `assets/audio/chat/${VOICE_MSG_ID}.wav`,
      url: 'https://cdn.example/chat/voice.wav',
      sha: 'sha-voice-1',
      size: 64,
    }),
    delete: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: MSG_ID,
    channel: 'public',
    userId: ACTOR,
    username: 'rani',
    displayName: 'Rani',
    avatarUrl: null,
    isVerifier: false,
    isSponsor: false,
    sponsorTier: null,
    displayedRoleBadge: null,
    kind: 'text',
    body: 'halo sambas',
    stickerId: null,
    audioUrl: null,
    audioPath: null,
    audioSha: null,
    durationMs: null,
    replyToId: null,
    replySnippet: null,
    replyUsername: null,
    editedAt: null,
    deletedAt: null,
    deletedBy: null,
    createdAt: new Date('2026-11-17T14:02:00.000Z'),
    updatedAt: null,
    ...overrides,
  };
}

function emptyRepo(overrides: Partial<ChatRepository> = {}): ChatRepository {
  return {
    create: vi.fn(async () => makeMessage()),
    findById: vi.fn(async () => makeMessage()),
    list: vi.fn(),
    editText: vi.fn(async () =>
      makeMessage({ body: 'disunting', editedAt: new Date() }),
    ),
    tombstone: vi.fn(async () =>
      makeMessage({
        body: null,
        stickerId: null,
        deletedAt: new Date(),
        deletedBy: ACTOR,
      }),
    ),
    listRevisions: vi.fn(async () => []),
    findLatestPing: vi.fn(async () => null),
    findModerationSnapshot: vi.fn(async () => null),
    listModerationSnapshots: vi.fn(async () => ({ items: [], hasMore: false })),
    listAround: vi.fn(async () => null),
    search: vi.fn(async () => ({ items: [], hasMore: false })),
    ...overrides,
  };
}

function emptyMirror(
  overrides: Partial<ChatSupabaseMirror> = {},
): ChatSupabaseMirror {
  return {
    upsert: vi.fn(async () => undefined),
    patch: vi.fn(async () => undefined),
    patchReplySnippets: vi.fn(async () => undefined),
    patchReactionSummary: vi.fn(async () => undefined),
    ...overrides,
  };
}

const userRepo = {
  findById: vi.fn(async () => ({
    id: ACTOR,
    username: 'rani',
    displayName: 'Rani',
    avatarUrl: null,
  })),
} as never;

const blocklistRepo = {
  listAllActiveWords: vi.fn(async () => []),
} as never;

describe('GetChatCapabilitiesUseCase', () => {
  it('reads voice.room_enabled from settings', async () => {
    const uc = new GetChatCapabilitiesUseCase({
      getByKeys: vi.fn(async () => [
        { key: 'voice.room_enabled', value: 'true' },
      ]),
    } as never);
    await expect(uc.execute()).resolves.toEqual({ voice_room_enabled: true });
  });

  it('defaults false when missing', async () => {
    const uc = new GetChatCapabilitiesUseCase({
      getByKeys: vi.fn(async () => []),
    } as never);
    await expect(uc.execute()).resolves.toEqual({ voice_room_enabled: false });
  });
});

const stickerRepo = {
  findActiveById: vi.fn(async (id: string) =>
    id
      ? {
          id,
          imageUrl: `https://cdn.example/${id}.png`,
          playOnce: false,
          sortOrder: 0,
          isActive: true,
          createdAt: new Date(),
          updatedAt: null,
          deletedAt: null,
        }
      : null,
  ),
} as never;

describe('CreateChatMessageUseCase', () => {
  it('insert Turso lalu mirror upsert', async () => {
    const repo = emptyRepo();
    const mirror = emptyMirror();
    const uc = new CreateChatMessageUseCase(
      repo,
      userRepo,
      blocklistRepo,
      mirror,
      stickerRepo,
    );
    const result = await uc.execute({
      userId: ACTOR,
      kind: 'text',
      body: 'halo sambas',
    });
    expect(result.body).toBe('halo sambas');
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'public',
        kind: 'text',
        body: 'halo sambas',
        username: 'rani',
        displayName: 'Rani',
      }),
    );
    expect(mirror.upsert).toHaveBeenCalledWith(result);
  });

  it('sensor email di body jadi ***', async () => {
    const repo = emptyRepo({
      create: vi.fn(async (input) => makeMessage({ body: input.body ?? null })),
    });
    const uc = new CreateChatMessageUseCase(
      repo,
      userRepo,
      blocklistRepo,
      emptyMirror(),
      stickerRepo,
    );
    const result = await uc.execute({
      userId: ACTOR,
      kind: 'text',
      body: 'hubungi a@b.co ya',
    });
    expect(result.body).toBe('hubungi *** ya');
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'hubungi *** ya' }),
    );
  });

  it('gagal validasi bila body teks kosong', async () => {
    const uc = new CreateChatMessageUseCase(
      emptyRepo(),
      userRepo,
      blocklistRepo,
      emptyMirror(),
      stickerRepo,
    );
    await expect(
      uc.execute({ userId: ACTOR, kind: 'text', body: '   ' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('gagal validasi sticker tanpa sticker_id', async () => {
    const uc = new CreateChatMessageUseCase(
      emptyRepo(),
      userRepo,
      blocklistRepo,
      emptyMirror(),
      stickerRepo,
    );
    await expect(
      uc.execute({ userId: ACTOR, kind: 'sticker', stickerId: '' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('gagal validasi sticker id tidak aktif', async () => {
    const missing = {
      findActiveById: vi.fn(async () => null),
    } as never;
    const uc = new CreateChatMessageUseCase(
      emptyRepo(),
      userRepo,
      blocklistRepo,
      emptyMirror(),
      missing,
    );
    await expect(
      uc.execute({ userId: ACTOR, kind: 'sticker', stickerId: 'ghost' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('CreateChatVoiceNoteUseCase', () => {
  it('upload path assets/audio/chat/... lalu insert voice_note + mirror tanpa path/sha', async () => {
    const created = makeMessage({
      id: VOICE_MSG_ID,
      kind: 'voice_note',
      body: null,
      audioUrl: 'https://cdn.example/chat/voice.wav',
      audioPath: `assets/audio/chat/${VOICE_MSG_ID}.wav`,
      audioSha: 'sha-voice-1',
      durationMs: 4200,
    });
    const repo = emptyRepo({
      create: vi.fn(async () => created),
    });
    const mirror = emptyMirror();
    const storage = makeStorage();
    const uc = new CreateChatVoiceNoteUseCase(
      repo,
      userRepo,
      storage,
      mirror,
    );

    const result = await uc.execute({
      userId: ACTOR,
      bytes: makeWavBytes(),
      mimeType: 'audio/wav',
      filename: 'note.wav',
      durationMs: 4200,
    });

    expect(storage.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        path: expect.stringMatching(/^assets\/audio\/chat\/.+\.wav$/),
        mimeType: 'audio/wav',
      }),
    );
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'voice_note',
        body: null,
        audioUrl: 'https://cdn.example/chat/voice.wav',
        audioPath: expect.stringMatching(/^assets\/audio\/chat\//),
        audioSha: 'sha-voice-1',
        durationMs: 4200,
      }),
    );
    // Use-case mirror.upsert(entity); ChatSupabaseMirror.toMirrorPayload
    // sengaja tanpa audio_path/audio_sha (hanya audio_url + duration_ms).
    expect(mirror.upsert).toHaveBeenCalledWith(result);
    expect(result.audioUrl).toBe('https://cdn.example/chat/voice.wav');
    expect(result.durationMs).toBe(4200);
    expect(result.audioPath).toMatch(/^assets\/audio\/chat\//);
    expect(result.audioSha).toBe('sha-voice-1');
  });

  it('upload gagal → tidak insert Turso', async () => {
    const repo = emptyRepo();
    const storage = makeStorage({
      upload: vi.fn().mockRejectedValue(new Error('github down')),
    });
    const uc = new CreateChatVoiceNoteUseCase(
      repo,
      userRepo,
      storage,
      emptyMirror(),
    );
    await expect(
      uc.execute({
        userId: ACTOR,
        bytes: makeWavBytes(),
        mimeType: 'audio/wav',
        durationMs: 2000,
      }),
    ).rejects.toThrow('github down');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('duration di luar 1000..60000 → ValidationError', async () => {
    const uc = new CreateChatVoiceNoteUseCase(
      emptyRepo(),
      userRepo,
      makeStorage(),
      emptyMirror(),
    );
    await expect(
      uc.execute({
        userId: ACTOR,
        bytes: makeWavBytes(),
        mimeType: 'audio/wav',
        durationMs: 500,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      uc.execute({
        userId: ACTOR,
        bytes: makeWavBytes(),
        mimeType: 'audio/wav',
        durationMs: 60_001,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('EditChatMessageUseCase', () => {
  it('menulis revisi body lama lalu mirror patch', async () => {
    const repo = emptyRepo({
      findById: vi.fn(async () => makeMessage({ body: 'lama' })),
      editText: vi.fn(async () =>
        makeMessage({ body: 'baru', editedAt: new Date() }),
      ),
    });
    const mirror = emptyMirror();
    const uc = new EditChatMessageUseCase(repo, blocklistRepo, mirror);
    const result = await uc.execute({
      messageId: MSG_ID,
      actorId: ACTOR,
      body: 'baru',
    });
    expect(repo.editText).toHaveBeenCalledWith(
      expect.objectContaining({
        id: MSG_ID,
        editorId: ACTOR,
        previousBody: 'lama',
        body: 'baru',
      }),
    );
    expect(mirror.patch).toHaveBeenCalledWith(result);
  });

  it('voice_note tidak bisa disunting', async () => {
    const repo = emptyRepo({
      findById: vi.fn(async () =>
        makeMessage({
          kind: 'voice_note',
          body: null,
          audioUrl: 'https://cdn.example/a.wav',
          durationMs: 3000,
        }),
      ),
    });
    const uc = new EditChatMessageUseCase(repo, blocklistRepo, emptyMirror());
    await expect(
      uc.execute({
        messageId: MSG_ID,
        actorId: ACTOR,
        body: 'coba ganti teks',
      }),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(repo.editText).not.toHaveBeenCalled();
  });
});

describe('DeleteChatMessageUseCase', () => {
  it('tombstone lalu mirror patch', async () => {
    const tombstoned = makeMessage({
      body: null,
      deletedAt: new Date(),
      deletedBy: ACTOR,
    });
    const repo = emptyRepo({
      tombstone: vi.fn(async () => tombstoned),
    });
    const mirror = emptyMirror();
    const uc = new DeleteChatMessageUseCase(repo, mirror);
    const result = await uc.execute({ messageId: MSG_ID, actorId: ACTOR });
    expect(repo.tombstone).toHaveBeenCalledWith(
      expect.objectContaining({
        id: MSG_ID,
        deletedBy: ACTOR,
        reason: 'author',
      }),
    );
    expect(mirror.patch).toHaveBeenCalledWith(result);
    expect(mirror.patchReplySnippets).toHaveBeenCalledWith(
      MSG_ID,
      'Pesan dihapus',
    );
    expect(result.body).toBeNull();
  });

  it('voice_note → storage.delete dipanggil lalu tombstone', async () => {
    const voice = makeMessage({
      kind: 'voice_note',
      body: null,
      audioUrl: 'https://cdn.example/chat/voice.wav',
      audioPath: 'assets/audio/chat/01CHATVOICE000000000000001.wav',
      audioSha: 'sha-voice-1',
      durationMs: 4200,
    });
    const tombstoned = makeMessage({
      kind: 'voice_note',
      body: null,
      audioUrl: null,
      audioPath: null,
      audioSha: null,
      durationMs: null,
      deletedAt: new Date(),
      deletedBy: ACTOR,
    });
    const repo = emptyRepo({
      findById: vi.fn(async () => voice),
      tombstone: vi.fn(async () => tombstoned),
    });
    const storage = makeStorage();
    const mirror = emptyMirror();
    const uc = new DeleteChatMessageUseCase(repo, mirror, storage);
    await uc.execute({ messageId: MSG_ID, actorId: ACTOR });
    expect(storage.delete).toHaveBeenCalledWith(
      'assets/audio/chat/01CHATVOICE000000000000001.wav',
      'sha-voice-1',
    );
    expect(repo.tombstone).toHaveBeenCalled();
    expect(mirror.patch).toHaveBeenCalledWith(tombstoned);
  });
});

describe('ListChatRevisionsUseCase', () => {
  it('pesan terhapus → CHAT_MESSAGE_NOT_FOUND (riwayat tidak bisa dibaca)', async () => {
    const repo = emptyRepo({
      findById: vi.fn(async () => makeMessage({ deletedAt: new Date() })),
    });
    const uc = new ListChatRevisionsUseCase(repo);
    await expect(uc.execute(MSG_ID)).rejects.toThrow('Pesan tidak ditemukan');
    expect(repo.listRevisions).not.toHaveBeenCalled();
  });

  it('pesan hidup → daftar revisi', async () => {
    const revisions = [
      {
        id: 'rev-1',
        messageId: MSG_ID,
        editorId: ACTOR,
        body: 'halo lama',
        createdAt: new Date('2026-11-17T14:00:00.000Z'),
      },
    ];
    const repo = emptyRepo({ listRevisions: vi.fn(async () => revisions) });
    const uc = new ListChatRevisionsUseCase(repo);
    await expect(uc.execute(MSG_ID)).resolves.toEqual(revisions);
  });
});

describe('GetChatModerationSnapshotUseCase', () => {
  const snapshot = {
    messageId: MSG_ID,
    userId: ACTOR,
    username: 'rani',
    displayName: 'Rani',
    kind: 'text' as const,
    body: 'isi asli',
    stickerId: null,
    replyToId: null,
    replySnippet: null,
    revisions: [{ body: 'versi awal', editorId: ACTOR, createdAt: '2026-11-17T14:00:00.000Z' }],
    messageCreatedAt: new Date('2026-11-17T13:59:00.000Z'),
    deletedAt: new Date('2026-11-17T14:05:00.000Z'),
    deletedBy: ACTOR,
    deletionReason: 'author',
    snapshotAt: new Date('2026-11-17T14:05:00.000Z'),
  };

  it('snapshot tidak ada → CHAT_MESSAGE_SNAPSHOT_NOT_FOUND', async () => {
    const repo = emptyRepo({ findModerationSnapshot: vi.fn(async () => null) });
    const audit = {
      record: vi.fn(async () => undefined),
      recordMany: vi.fn(async () => undefined),
      list: vi.fn(),
    };
    const uc = new GetChatModerationSnapshotUseCase(repo, audit);
    await expect(
      uc.execute({ messageId: MSG_ID, actorId: 'ADMIN' }),
    ).rejects.toThrow('Salinan moderasi pesan tidak ditemukan');
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('snapshot ada → dikembalikan dan akses dicatat audit', async () => {
    const repo = emptyRepo({
      findModerationSnapshot: vi.fn(async () => snapshot),
    });
    const audit = {
      record: vi.fn(async () => undefined),
      recordMany: vi.fn(async () => undefined),
      list: vi.fn(),
    };
    const uc = new GetChatModerationSnapshotUseCase(repo, audit);
    const result = await uc.execute({
      messageId: MSG_ID,
      actorId: 'ADMIN',
      requestId: 'req-1',
    });
    expect(result).toEqual(snapshot);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'ADMIN',
        action: 'chat.moderation_snapshot.view',
        entityType: 'chat_message',
        entityId: MSG_ID,
        requestId: 'req-1',
      }),
    );
  });
});

describe('ChatSupabaseMirror payload', () => {
  it('toMirrorPayload membawa field lencana peran', () => {
    const payload = toMirrorPayload(
      makeMessage({
        isVerifier: true,
        isSponsor: true,
        sponsorTier: 'emas',
        displayedRoleBadge: 'sponsor',
      }),
    );
    expect(payload.is_verifier).toBe(true);
    expect(payload.is_sponsor).toBe(true);
    expect(payload.sponsor_tier).toBe('emas');
    expect(payload.displayed_role_badge).toBe('sponsor');
    expect(payload).not.toHaveProperty('audio_path');
    expect(payload).not.toHaveProperty('audio_sha');
  });
});

describe('chat hashtags', () => {
  it('pesan teks publik mengindeks tag di body', async () => {
    const hashtags = {
      indexHashtags: vi.fn().mockResolvedValue(undefined),
      clearHashtagsForSource: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new CreateChatMessageUseCase(
      emptyRepo({
        create: vi.fn(async (input) => makeMessage({ body: input.body ?? null })),
      }),
      userRepo,
      blocklistRepo,
      emptyMirror(),
      stickerRepo,
      undefined,
      undefined,
      undefined,
      hashtags,
    );
    await uc.execute({
      userId: ACTOR,
      kind: 'text',
      body: 'lihat #Gawai malam ini',
    });
    expect(hashtags.indexHashtags).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceKind: 'chat',
        sourceId: MSG_ID,
        authorId: ACTOR,
        body: 'lihat #Gawai malam ini',
      }),
    );
  });

  it('pesan teks tanpa # tidak memanggil index hashtag', async () => {
    const hashtags = {
      indexHashtags: vi.fn().mockResolvedValue(undefined),
      clearHashtagsForSource: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new CreateChatMessageUseCase(
      emptyRepo({
        create: vi.fn(async (input) => makeMessage({ body: input.body ?? null })),
      }),
      userRepo,
      blocklistRepo,
      emptyMirror(),
      stickerRepo,
      undefined,
      undefined,
      undefined,
      hashtags,
    );
    await uc.execute({
      userId: ACTOR,
      kind: 'text',
      body: 'halo tanpa tag',
    });
    expect(hashtags.indexHashtags).not.toHaveBeenCalled();
  });

  it('edit mengindeks dengan createdAt asli', async () => {
    const createdAt = new Date('2026-11-17T14:02:00.000Z');
    const updatedAt = new Date('2026-12-18T06:00:00.000Z');
    const hashtags = {
      indexHashtags: vi.fn().mockResolvedValue(undefined),
      clearHashtagsForSource: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new EditChatMessageUseCase(
      emptyRepo({
        findById: vi.fn(async () => makeMessage({ body: 'lama #gawai', createdAt })),
        editText: vi.fn(async () =>
          makeMessage({
            body: 'baru #gawai',
            createdAt,
            updatedAt,
            editedAt: updatedAt,
          }),
        ),
      }),
      blocklistRepo,
      emptyMirror(),
      undefined,
      undefined,
      hashtags,
    );
    await uc.execute({
      messageId: MSG_ID,
      actorId: ACTOR,
      body: 'baru #gawai',
    });
    expect(hashtags.indexHashtags).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceKind: 'chat',
        sourceId: MSG_ID,
        createdAt,
        body: 'baru #gawai',
      }),
    );
  });

  it('hapus pesan membersihkan index chat', async () => {
    const hashtags = {
      indexHashtags: vi.fn().mockResolvedValue(undefined),
      clearHashtagsForSource: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new DeleteChatMessageUseCase(
      emptyRepo(),
      emptyMirror(),
      undefined,
      undefined,
      hashtags,
    );
    await uc.execute({ messageId: MSG_ID, actorId: ACTOR });
    expect(hashtags.clearHashtagsForSource).toHaveBeenCalledWith({
      sourceKind: 'chat',
      sourceId: MSG_ID,
    });
  });
});
