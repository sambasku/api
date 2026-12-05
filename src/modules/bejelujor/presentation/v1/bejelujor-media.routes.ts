import type { Context, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { detectAttachmentMime } from '@/modules/cashflow/domain/cashflow-attachment-rules';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  ValidationError,
} from '@/shared/errors/app-error';
import { rateLimit } from '@/shared/middlewares/rate-limit.middleware';
import { createOpenApiApp } from '@/shared/openapi/openapi-app';
import type { PrivateImageStorage } from '@/shared/storage/cloudinary/private-image-storage';
import type { AppVariables } from '@/shared/types';
import { BJ_ULID_RE } from '../../domain/ops';
import type { BejelujorSyncRepository } from '../../infrastructure/bejelujor-sync.repository';

/** Spec Bejelujor: sisi 1024 px, JPEG q90 di klien; server tolak >1.5 MB. */
export const BJ_MEDIA_UPLOAD_MAX_BYTES = 1536 * 1024;
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const DOWNLOAD_URL_TTL_SECONDS = 600;
const WRITER_ROLES = ['owner', 'editor'] as const;

const IMAGE_FORMAT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const ulidSchema = z.string().regex(BJ_ULID_RE, 'ID tidak valid.');

class MediaTooLargeError extends AppError {
  statusCode = 413;
  errorCode = 'FOTO_TERLALU_BESAR';
  constructor() {
    super('Foto terlalu besar. Batas 1,5 MB, kecilkan dulu ya.');
  }
}

export interface BejelujorMediaRoutesDeps {
  storage: PrivateImageStorage | null;
  repo: Pick<BejelujorSyncRepository, 'findMembership'>;
  authenticate: MiddlewareHandler<{ Variables: AppVariables }>;
}

type AppContext = Context<{ Variables: AppVariables }>;

function userIdOf(c: AppContext): string {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError('Kamu harus login untuk mengakses fitur ini.');
  return user.user_id;
}

function parseOr400<T>(schema: z.ZodType<T>, value: unknown, field: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError([{ field, message: result.error.issues[0]?.message ?? 'Tidak valid.' }]);
  }
  return result.data;
}

function publicIdFor(treeId: string, mediaId: string): string {
  return `bejelujor/${treeId}/${mediaId}`;
}

/**
 * Unggah foto privat Cloudinary untuk media silsilah online.
 * Mount: `/api/v1/bejelujor` → POST `/trees/:treeId/media/:mediaId/upload`
 */
export function createBejelujorMediaRoutes(deps: BejelujorMediaRoutesDeps) {
  const routes = createOpenApiApp();
  const auth = deps.authenticate;
  const perUser = rateLimit({
    points: 30,
    duration: 60,
    keyFn: (c) => c.get('user')?.user_id ?? '',
  });

  function storage(): PrivateImageStorage {
    if (!deps.storage) {
      throw new ServiceUnavailableError(
        'CLOUDINARY_UNAVAILABLE',
        'Penyimpanan foto privat belum dikonfigurasi - isi CLOUDINARY_URL',
      );
    }
    return deps.storage;
  }

  routes.post('/trees/:treeId/media/:mediaId/upload', auth, perUser, async (c) => {
    const userId = userIdOf(c);
    const treeId = parseOr400(ulidSchema, c.req.param('treeId'), 'treeId');
    const mediaId = parseOr400(ulidSchema, c.req.param('mediaId'), 'mediaId');
    const membership = await deps.repo.findMembership(treeId, userId);
    if (!membership) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');
    if (!(WRITER_ROLES as readonly string[]).includes(membership.role)) {
      throw new ForbiddenError('FORBIDDEN_ROLE', 'Peran kamu hanya bisa melihat silsilah ini.');
    }

    const store = storage();
    const declared = Number(c.req.header('content-length') ?? 0);
    if (declared > BJ_MEDIA_UPLOAD_MAX_BYTES + MULTIPART_OVERHEAD_BYTES) {
      throw new MediaTooLargeError();
    }

    const body = await c.req.parseBody();
    const file = body['file'];
    if (!(file instanceof File)) {
      throw new ValidationError([{ field: 'file', message: 'Pilih fotonya dulu ya.' }]);
    }
    if (file.size > BJ_MEDIA_UPLOAD_MAX_BYTES) throw new MediaTooLargeError();

    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectAttachmentMime(bytes);
    if (!mime || !(mime in IMAGE_FORMAT)) {
      throw new ValidationError([{ field: 'file', message: 'Foto harus JPEG, PNG, atau WebP.' }]);
    }

    const publicId = publicIdFor(treeId, mediaId);
    const uploaded = await store.upload({ publicId, bytes, mime });
    const format = uploaded.format || IMAGE_FORMAT[mime]!;
    return c.json(
      {
        success: true as const,
        data: {
          media_id: mediaId,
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

  routes.get('/trees/:treeId/media/:mediaId/url', auth, perUser, async (c) => {
    const userId = userIdOf(c);
    const treeId = parseOr400(ulidSchema, c.req.param('treeId'), 'treeId');
    const mediaId = parseOr400(ulidSchema, c.req.param('mediaId'), 'mediaId');
    const format = parseOr400(
      z.enum(['jpg', 'png', 'webp']),
      c.req.query('format') ?? 'jpg',
      'format',
    );
    const membership = await deps.repo.findMembership(treeId, userId);
    if (!membership) throw new NotFoundError('TREE_NOT_FOUND', 'Silsilah tidak ditemukan.');

    const store = storage();
    return c.json({
      success: true as const,
      data: {
        download_url: await store.downloadUrl(publicIdFor(treeId, mediaId), format, DOWNLOAD_URL_TTL_SECONDS),
        expires_in: DOWNLOAD_URL_TTL_SECONDS,
      },
    });
  });

  return routes;
}
