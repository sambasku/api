import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/config/env', () => ({ env: { NODE_ENV: 'test' } }));

import { parseCloudinaryUrl } from '../../cloudinary-config';
import { signCloudinaryParams } from '../../cloudinary-signature';
import { CloudinaryPrivateImageStorage } from '../../private-image-storage';

const CONFIG = { cloudName: 'demo-cloud', apiKey: '123456789012345', apiSecret: 'super-secret-value' };

describe('signCloudinaryParams', () => {
  it('cocok dengan vektor contoh dokumentasi Cloudinary', async () => {
    const signature = await signCloudinaryParams(
      { timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' },
      'abcd',
    );
    expect(signature).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('mengabaikan param kosong / undefined', async () => {
    const a = await signCloudinaryParams({ public_id: 'x', timestamp: 1, eager: undefined, tags: '' }, 's');
    const b = await signCloudinaryParams({ public_id: 'x', timestamp: 1 }, 's');
    expect(a).toBe(b);
  });
});

describe('parseCloudinaryUrl', () => {
  it('membaca key, secret, cloud', () => {
    expect(parseCloudinaryUrl('cloudinary://111:abc-DEF_9@my-cloud')).toEqual({
      apiKey: '111',
      apiSecret: 'abc-DEF_9',
      cloudName: 'my-cloud',
    });
  });

  it('kosong = null', () => {
    expect(parseCloudinaryUrl(undefined)).toBeNull();
    expect(parseCloudinaryUrl('  ')).toBeNull();
  });

  it('menolak placeholder dashboard dan format salah', () => {
    expect(() => parseCloudinaryUrl('cloudinary://<your_api_key>:<your_api_secret>@cloud')).toThrow();
    expect(() => parseCloudinaryUrl('https://api.cloudinary.com')).toThrow();
    expect(() => parseCloudinaryUrl('cloudinary://keyonly@cloud')).toThrow();
  });
});

function okJson(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

describe('CloudinaryPrivateImageStorage', () => {
  it('upload: signed, type=authenticated, tanpa secret di body', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      okJson({ public_id: 'bejelujor/t/m', bytes: 1234, width: 800, height: 600, format: 'jpg' }),
    );
    const storage = new CloudinaryPrivateImageStorage(CONFIG, fetchMock as unknown as typeof fetch);

    const result = await storage.upload({ publicId: 'bejelujor/t/m', bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' });

    expect(result).toEqual({ publicId: 'bejelujor/t/m', bytes: 1234, width: 800, height: 600, format: 'jpg' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/upload');
    const form = init!.body as FormData;
    expect(form.get('type')).toBe('authenticated');
    expect(form.get('public_id')).toBe('bejelujor/t/m');
    expect(form.get('overwrite')).toBe('false');
    expect(form.get('api_key')).toBe(CONFIG.apiKey);
    expect(form.get('file')).toBeInstanceOf(Blob);
    const timestamp = String(form.get('timestamp'));
    expect(form.get('signature')).toBe(
      await signCloudinaryParams(
        { overwrite: 'false', public_id: 'bejelujor/t/m', timestamp, type: 'authenticated' },
        CONFIG.apiSecret,
      ),
    );
    for (const [, value] of form.entries()) {
      if (typeof value === 'string') expect(value).not.toContain(CONFIG.apiSecret);
    }
  });

  it('upload: respons non-2xx jadi CLOUDINARY_UPLOAD_FAILED', async () => {
    const fetchMock = vi.fn(async () => new Response('bad', { status: 401 }));
    const storage = new CloudinaryPrivateImageStorage(CONFIG, fetchMock as unknown as typeof fetch);
    await expect(
      storage.upload({ publicId: 'x', bytes: new Uint8Array([1]), mime: 'image/jpeg' }),
    ).rejects.toMatchObject({ errorCode: 'CLOUDINARY_UPLOAD_FAILED' });
  });

  it('destroy: type=authenticated + invalidate, gagal tidak melempar', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => okJson({ result: 'ok' }));
    const storage = new CloudinaryPrivateImageStorage(CONFIG, fetchMock as unknown as typeof fetch);
    await storage.destroy('bejelujor/t/m');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/destroy');
    const form = init!.body as FormData;
    expect(form.get('type')).toBe('authenticated');
    expect(form.get('invalidate')).toBe('true');

    const failing = new CloudinaryPrivateImageStorage(CONFIG, vi.fn(async () => {
      throw new Error('network');
    }) as unknown as typeof fetch);
    await expect(failing.destroy('x')).resolves.toBeUndefined();
  });

  it('downloadUrl: signed, kedaluwarsa, tanpa secret di URL', async () => {
    const storage = new CloudinaryPrivateImageStorage(CONFIG, vi.fn() as unknown as typeof fetch);
    const url = new URL(await storage.downloadUrl('bejelujor/t/m', 'jpg', 600));
    expect(`${url.origin}${url.pathname}`).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/download');
    const q = url.searchParams;
    expect(q.get('type')).toBe('authenticated');
    expect(Number(q.get('expires_at')) - Number(q.get('timestamp'))).toBe(600);
    expect(q.get('signature')).toBe(
      await signCloudinaryParams(
        {
          expires_at: q.get('expires_at')!,
          format: 'jpg',
          public_id: 'bejelujor/t/m',
          timestamp: q.get('timestamp')!,
          type: 'authenticated',
        },
        CONFIG.apiSecret,
      ),
    );
    expect(url.toString()).not.toContain(CONFIG.apiSecret);
  });
});
