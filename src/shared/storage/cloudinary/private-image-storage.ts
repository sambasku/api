import { env } from '@/shared/config/env';
import { BadGatewayError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';
import { type CloudinaryConfig, parseCloudinaryUrl } from './cloudinary-config';
import { signCloudinaryParams } from './cloudinary-signature';

export interface UploadedPrivateImage {
  publicId: string;
  bytes: number;
  width: number;
  height: number;
  format: string;
}

/** Gambar privat: tidak ada URL publik, akses hanya lewat link unduh berumur pendek. */
export interface PrivateImageStorage {
  upload(input: { publicId: string; bytes: Uint8Array; mime: string }): Promise<UploadedPrivateImage>;
  /** Best-effort; aset yang sudah tidak ada dianggap sukses. */
  destroy(publicId: string): Promise<void>;
  downloadUrl(publicId: string, format: string, expiresInSeconds: number): Promise<string>;
}

const API_BASE = 'https://api.cloudinary.com/v1_1';
const DELIVERY_TYPE = 'authenticated';
const TIMEOUT_MS = 20_000;

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export class CloudinaryPrivateImageStorage implements PrivateImageStorage {
  constructor(
    private readonly config: CloudinaryConfig,
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  private endpoint(action: string): string {
    return `${API_BASE}/${this.config.cloudName}/image/${action}`;
  }

  private async post(action: string, form: FormData): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      return await this.fetchImpl(this.endpoint(action), { method: 'POST', body: form, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  private async signedForm(params: Record<string, string>): Promise<FormData> {
    const signature = await signCloudinaryParams(params, this.config.apiSecret);
    const form = new FormData();
    for (const [k, v] of Object.entries(params)) form.append(k, v);
    form.append('api_key', this.config.apiKey);
    form.append('signature', signature);
    return form;
  }

  async upload(input: { publicId: string; bytes: Uint8Array; mime: string }): Promise<UploadedPrivateImage> {
    const form = await this.signedForm({
      overwrite: 'false',
      public_id: input.publicId,
      timestamp: String(nowSeconds()),
      type: DELIVERY_TYPE,
    });
    form.append('file', new Blob([input.bytes as Uint8Array<ArrayBuffer>], { type: input.mime }), 'upload');

    let res: Response;
    try {
      res = await this.post('upload', form);
    } catch (err) {
      logger.error({ err, publicId: input.publicId }, 'Cloudinary upload network error');
      throw new BadGatewayError('CLOUDINARY_UPLOAD_FAILED', 'Gagal mengunggah foto ke penyimpanan. Coba lagi ya.');
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      logger.error(
        { status: res.status, body: body.slice(0, 300), publicId: input.publicId },
        'Cloudinary upload rejected',
      );
      throw new BadGatewayError('CLOUDINARY_UPLOAD_FAILED', 'Gagal mengunggah foto ke penyimpanan. Coba lagi ya.');
    }
    const json = (await res.json()) as {
      public_id?: string;
      bytes?: number;
      width?: number;
      height?: number;
      format?: string;
    };
    if (!json.public_id) {
      throw new BadGatewayError('CLOUDINARY_UPLOAD_FAILED', 'Respons penyimpanan foto tidak lengkap.');
    }
    return {
      publicId: json.public_id,
      bytes: json.bytes ?? input.bytes.byteLength,
      width: json.width ?? 0,
      height: json.height ?? 0,
      format: json.format ?? '',
    };
  }

  async destroy(publicId: string): Promise<void> {
    try {
      const form = await this.signedForm({
        invalidate: 'true',
        public_id: publicId,
        timestamp: String(nowSeconds()),
        type: DELIVERY_TYPE,
      });
      const res = await this.post('destroy', form);
      if (!res.ok) {
        logger.warn({ status: res.status, publicId }, 'Cloudinary destroy gagal (best-effort)');
      }
    } catch (err) {
      logger.warn({ err, publicId }, 'Cloudinary destroy error (best-effort)');
    }
  }

  async downloadUrl(publicId: string, format: string, expiresInSeconds: number): Promise<string> {
    const now = nowSeconds();
    const params: Record<string, string> = {
      expires_at: String(now + expiresInSeconds),
      format,
      public_id: publicId,
      timestamp: String(now),
      type: DELIVERY_TYPE,
    };
    const signature = await signCloudinaryParams(params, this.config.apiSecret);
    const query = new URLSearchParams({ ...params, api_key: this.config.apiKey, signature });
    return `${this.endpoint('download')}?${query.toString()}`;
  }
}

/**
 * Null = CLOUDINARY_URL kosong atau salah format (pemanggil membalas 503
 * CLOUDINARY_UNAVAILABLE). Salah format di-log, tidak crash: satu secret foto
 * yang keliru tidak boleh menjatuhkan seluruh API.
 */
export function createPrivateImageStorage(): PrivateImageStorage | null {
  try {
    const config = parseCloudinaryUrl(env.CLOUDINARY_URL);
    return config ? new CloudinaryPrivateImageStorage(config) : null;
  } catch (err) {
    logger.error({ err }, 'CLOUDINARY_URL tidak valid - foto privat dimatikan');
    return null;
  }
}
