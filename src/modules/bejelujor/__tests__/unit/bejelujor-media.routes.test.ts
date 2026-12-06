import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/logging/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { Hono, type MiddlewareHandler } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import { errorHandler } from '@/shared/middlewares/error-handler.middleware';
import type { PrivateImageStorage } from '@/shared/storage/cloudinary/private-image-storage';
import type { AppVariables } from '@/shared/types';
import {
  BJ_MEDIA_UPLOAD_MAX_BYTES,
  createBejelujorMediaRoutes,
} from '../../presentation/v1/bejelujor-media.routes';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const TREE_ID = '01JF0000000000000000000001';
const MEDIA_ID = '01JF0000000000000000000002';

function fakeStorage(): PrivateImageStorage & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    upload: vi.fn(async ({ publicId, bytes }) => {
      calls.push(`upload:${publicId}`);
      return { publicId, bytes: bytes.byteLength, width: 10, height: 10, format: 'jpg' };
    }),
    destroy: vi.fn(async (publicId: string) => {
      calls.push(`destroy:${publicId}`);
    }),
    downloadUrl: vi.fn(async (publicId: string) => `https://dl.test/${publicId}`),
  };
}

function appWith(opts: {
  storage: PrivateImageStorage | null;
  role?: 'owner' | 'editor' | 'viewer' | null;
  loggedIn?: boolean;
}) {
  const authenticate: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
    if (opts.loggedIn === false) {
      throw new UnauthorizedError('Kamu harus login untuk mengakses fitur ini.');
    }
    c.set('user', { user_id: 'user-a', roles: ['user'] } as unknown as AppVariables['user']);
    await next();
  };
  const role = opts.role === undefined ? 'owner' : opts.role;
  const app = new Hono();
  app.onError(errorHandler);
  app.route(
    '/',
    createBejelujorMediaRoutes({
      storage: opts.storage,
      repo: {
        findMembership: vi.fn(async () =>
          role
            ? {
                treeId: TREE_ID,
                title: 'Uji',
                rev: 1,
                role,
              }
            : null,
        ),
      },
      authenticate,
    }),
  );
  return app;
}

function uploadRequest(bytes: Uint8Array, name = 'foto.jpg'): RequestInit {
  const form = new FormData();
  form.append('file', new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'image/jpeg' }));
  return { method: 'POST', body: form };
}

describe('bejelujor media routes', () => {
  it('tanpa login 401', async () => {
    const res = await appWith({ storage: fakeStorage(), loggedIn: false }).request(
      `/trees/${TREE_ID}/media/${MEDIA_ID}/upload`,
      uploadRequest(JPEG),
    );
    expect(res.status).toBe(401);
  });

  it('bukan anggota 404', async () => {
    const res = await appWith({ storage: fakeStorage(), role: null }).request(
      `/trees/${TREE_ID}/media/${MEDIA_ID}/upload`,
      uploadRequest(JPEG),
    );
    expect(res.status).toBe(404);
  });

  it('viewer 403', async () => {
    const res = await appWith({ storage: fakeStorage(), role: 'viewer' }).request(
      `/trees/${TREE_ID}/media/${MEDIA_ID}/upload`,
      uploadRequest(JPEG),
    );
    expect(res.status).toBe(403);
  });

  it('upload owner: public_id bejelujor/tree/media', async () => {
    const storage = fakeStorage();
    const res = await appWith({ storage }).request(
      `/trees/${TREE_ID}/media/${MEDIA_ID}/upload`,
      uploadRequest(JPEG),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      data: { public_id: string; download_url: string; media_id: string };
    };
    expect(body.data.public_id).toBe(`bejelujor/${TREE_ID}/${MEDIA_ID}`);
    expect(body.data.media_id).toBe(MEDIA_ID);
    expect(body.data.download_url).toContain(body.data.public_id);
    expect(storage.calls).toEqual([`upload:bejelujor/${TREE_ID}/${MEDIA_ID}`]);
  });

  it('file di atas 1.5 MB 413', async () => {
    const big = new Uint8Array(BJ_MEDIA_UPLOAD_MAX_BYTES + 1);
    big.set(JPEG);
    const storage = fakeStorage();
    const res = await appWith({ storage }).request(
      `/trees/${TREE_ID}/media/${MEDIA_ID}/upload`,
      uploadRequest(big),
    );
    expect(res.status).toBe(413);
    expect(storage.calls).toEqual([]);
  });
});
