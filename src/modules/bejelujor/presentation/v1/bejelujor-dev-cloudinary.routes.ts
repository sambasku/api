import type { Context, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { detectAttachmentMime } from '@/modules/cashflow/domain/cashflow-attachment-rules';
import { AppError, ServiceUnavailableError, UnauthorizedError, ValidationError } from '@/shared/errors/app-error';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import type { PrivateImageStorage } from '@/shared/storage/cloudinary/private-image-storage';
import type { AppVariables } from '@/shared/types';
import { generateId } from '@/shared/utils/ulid';
import { BJ_ULID_RE } from '../../domain/ops';

/** Batas foto Bejelujor (spec: sisi 1024 px, JPEG q90, ditolak di atas 1.5 MB). */
export const DEV_UPLOAD_MAX_BYTES = 1536 * 1024;
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const DOWNLOAD_URL_TTL_SECONDS = 600;

const IMAGE_FORMAT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const uploadIdSchema = z.string().regex(BJ_ULID_RE, 'ID unggahan tidak valid.');
const formatSchema = z.enum(['jpg', 'png', 'webp']);

class DevUploadTooLargeError extends AppError {
  statusCode = 413;
  errorCode = 'FOTO_TERLALU_BESAR';
  constructor() {
    super('Foto terlalu besar. Batas 1,5 MB, kecilkan dulu ya.');
  }
}

/** Route uji ini tidak pernah ada di production. */
export function shouldMountBejelujorDevRoutes(nodeEnv: string): boolean {
  return nodeEnv !== 'production';
}

export interface BejelujorDevCloudinaryRoutesDeps {
  storage: PrivateImageStorage | null;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}

function userIdOf(c: Context<{ Variables: AppVariables }>): string {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError('Kamu harus login untuk mengakses fitur ini.');
  return user.user_id;
}

/** `public_id` selalu dibentuk dari user login: user hanya bisa menyentuh unggahan sendiri. */
function publicIdFor(userId: string, uploadId: string): string {
  return `bejelujor/_devtool/${userId}/${uploadId}`;
}

function parseOr400<T>(schema: z.ZodType<T>, value: unknown, field: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError([{ field, message: result.error.issues[0]?.message ?? 'Tidak valid.' }]);
  }
  return result.data;
}

/**
 * Uji unggah foto privat Cloudinary dari DevTool mobile. Mount di
 * /api/v1/bejelujor/dev/cloudinary, HANYA saat NODE_ENV bukan production.
 * Tanpa tabel DB dan tanpa event aktivitas.
 */
export function createBejelujorDevCloudinaryRoutes(deps: BejelujorDevCloudinaryRoutesDeps) {
  const routes = createOpenApiApp();
  routes.use('*', deps.authenticate, rateLimit({ points: 20, duration: 60 }));

  function storage(): PrivateImageStorage {
    if (!deps.storage) {
      throw new ServiceUnavailableError(
        'CLOUDINARY_UNAVAILABLE',
        'Penyimpanan foto privat belum dikonfigurasi - isi CLOUDINARY_URL',
      );
    }
    return deps.storage;
  }

  routes.post('/uploads', async (c) => {
    const userId = userIdOf(c);
    const store = storage();
    const declared = Number(c.req.header('content-length') ?? 0);
    if (declared > DEV_UPLOAD_MAX_BYTES + MULTIPART_OVERHEAD_BYTES) throw new DevUploadTooLargeError();

    const body = await c.req.parseBody();
    const file = body['file'];
    if (!(file instanceof File)) {
      throw new ValidationError([{ field: 'file', message: 'Pilih fotonya dulu ya.' }]);
    }
    if (file.size > DEV_UPLOAD_MAX_BYTES) throw new DevUploadTooLargeError();

    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectAttachmentMime(bytes);
    if (!mime || !(mime in IMAGE_FORMAT)) {
      throw new ValidationError([{ field: 'file', message: 'Foto harus JPEG, PNG, atau WebP.' }]);
    }

    const id = generateId();
    const uploaded = await store.upload({ publicId: publicIdFor(userId, id), bytes, mime });
    const format = uploaded.format || IMAGE_FORMAT[mime]!;
    return c.json(
      {
        success: true as const,
        data: {
          id,
          public_id: uploaded.publicId,
          bytes: uploaded.bytes,
          width: uploaded.width,
          height: uploaded.height,
          format,
          download_url: await store.downloadUrl(uploaded.publicId, format, DOWNLOAD_URL_TTL_SECONDS),
          expires_in: DOWNLOAD_URL_TTL_SECONDS,
        },
      },
      201,
    );
  });

  routes.get('/uploads/:id/url', async (c) => {
    const userId = userIdOf(c);
    const store = storage();
    const id = parseOr400(uploadIdSchema, c.req.param('id'), 'id');
    const format = parseOr400(formatSchema, c.req.query('format') ?? 'jpg', 'format');
    return c.json({
      success: true as const,
      data: {
        download_url: await store.downloadUrl(publicIdFor(userId, id), format, DOWNLOAD_URL_TTL_SECONDS),
        expires_in: DOWNLOAD_URL_TTL_SECONDS,
      },
    });
  });

  routes.delete('/uploads/:id', async (c) => {
    const userId = userIdOf(c);
    const store = storage();
    const id = parseOr400(uploadIdSchema, c.req.param('id'), 'id');
    await store.destroy(publicIdFor(userId, id));
    return c.json({ success: true as const, data: { id } });
  });

  return routes;
}
