import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/logging/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import { Hono, type MiddlewareHandler } from 'hono';
import { UnauthorizedError } from '@/shared/errors/app-error';
import { errorHandler } from '@/shared/middlewares/error-handler.middleware';
import type { PrivateImageStorage } from '@/shared/storage/cloudinary/private-image-storage';
import type { AppVariables } from '@/shared/types';
import {
  createBejelujorDevCloudinaryRoutes,
  DEV_UPLOAD_MAX_BYTES,
  shouldMountBejelujorDevRoutes,
} from '../../presentation/v1/bejelujor-dev-cloudinary.routes';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const UPLOAD_ID = '01JF0000000000000000000000';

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

function appWith(opts: { storage: PrivateImageStorage | null; loggedIn?: boolean }) {
  const authenticate: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
    if (opts.loggedIn === false) throw new UnauthorizedError('Kamu harus login untuk mengakses fitur ini.');
    c.set('user', { user_id: 'user-a', roles: ['user'] } as unknown as AppVariables['user']);
    await next();
  };
  const app = new Hono();
  app.onError(errorHandler);
  app.route('/dev', createBejelujorDevCloudinaryRoutes({ storage: opts.storage, authenticate }));
  return app;
}

function uploadRequest(bytes: Uint8Array, name = 'foto.jpg'): RequestInit {
  const form = new FormData();
  form.append('file', new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'image/jpeg' }));
  return { method: 'POST', body: form };
}

describe('bejelujor dev cloudinary routes', () => {
  it('tidak di-mount di production', () => {
    expect(shouldMountBejelujorDevRoutes('production')).toBe(false);
    expect(shouldMountBejelujorDevRoutes('staging')).toBe(true);
    expect(shouldMountBejelujorDevRoutes('development')).toBe(true);
  });

  it('tanpa login 401', async () => {
    const res = await appWith({ storage: fakeStorage(), loggedIn: false }).request('/dev/uploads', uploadRequest(JPEG));
    expect(res.status).toBe(401);
  });

  it('CLOUDINARY_URL kosong 503 CLOUDINARY_UNAVAILABLE', async () => {
    const res = await appWith({ storage: null }).request('/dev/uploads', uploadRequest(JPEG));
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error_code: string }).error_code).toBe('CLOUDINARY_UNAVAILABLE');
  });

  it('upload sukses: public_id di folder user sendiri + link unduh', async () => {
    const storage = fakeStorage();
    const res = await appWith({ storage }).request('/dev/uploads', uploadRequest(JPEG));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { id: string; public_id: string; download_url: string; expires_in: number } };
    expect(body.data.public_id).toBe(`bejelujor/_devtool/user-a/${body.data.id}`);
    expect(body.data.download_url).toContain(body.data.public_id);
    expect(body.data.expires_in).toBe(600);
  });

  it('file di atas 1.5 MB 413', async () => {
    const big = new Uint8Array(DEV_UPLOAD_MAX_BYTES + 1);
    big.set(JPEG);
    const storage = fakeStorage();
    const res = await appWith({ storage }).request('/dev/uploads', uploadRequest(big));
    expect(res.status).toBe(413);
    expect(storage.calls).toEqual([]);
  });

  it('mime palsu (bukan gambar) 400', async () => {
    const storage = fakeStorage();
    const pdf = new TextEncoder().encode('%PDF-1.4 palsu');
    const res = await appWith({ storage }).request('/dev/uploads', uploadRequest(pdf, 'foto.jpg'));
    expect(res.status).toBe(400);
    expect(storage.calls).toEqual([]);
  });

  it('url dan hapus memakai public_id user login, id tidak valid 400', async () => {
    const storage = fakeStorage();
    const app = appWith({ storage });

    const url = await app.request(`/dev/uploads/${UPLOAD_ID}/url?format=jpg`);
    expect(url.status).toBe(200);
    expect(storage.downloadUrl).toHaveBeenCalledWith(`bejelujor/_devtool/user-a/${UPLOAD_ID}`, 'jpg', 600);

    const del = await app.request(`/dev/uploads/${UPLOAD_ID}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    expect(storage.calls).toContain(`destroy:bejelujor/_devtool/user-a/${UPLOAD_ID}`);

    const bad = await app.request('/dev/uploads/..%2Fuser-b%2Fx', { method: 'DELETE' });
    expect([400, 404]).toContain(bad.status);
    expect(storage.calls.filter((c) => c.startsWith('destroy:'))).toHaveLength(1);
  });
});
