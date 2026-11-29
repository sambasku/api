import type { ErrorHandler } from 'hono';
import type { z } from 'zod';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  RateLimitedError,
  UnauthorizedError,
  ValidationError,
} from '@/shared/errors/app-error';
import { isCapacityFailure } from '@/shared/errors/infra-failure';
import { logger } from '@/shared/logging/logger';

// Dipasang sekali di main.ts via app.onError(errorHandler) -
// controller tidak perlu try-catch manual.
export const errorHandler: ErrorHandler = (err, c) => {
  if (err instanceof AppError) {
    if (err instanceof RateLimitedError) {
      c.header('Retry-After', String(err.retryAfterSeconds));
    }
    const body: {
      success: false;
      error_code: string;
      message: string;
      details:
        | { field: string; message: string }[]
        | null;
      data?: Record<string, unknown> | null;
    } = {
      success: false as const,
      error_code: err.errorCode,
      message: err.message,
      details:
        err instanceof ValidationError
          ? err.details
          : err instanceof BadRequestError
            ? err.details
            : err instanceof ForbiddenError
              ? err.details
              : err instanceof UnauthorizedError
                ? err.details
                : null,
    };
    if (err instanceof ConflictError && err.data) {
      body.data = err.data;
    }
    if (err instanceof RateLimitedError) {
      // Duplikat header Retry-After supaya klien (mobile) bisa hitung jam
      // reset kuota meski header hilang di proxy.
      body.data = {
        ...(body.data ?? {}),
        retry_after: err.retryAfterSeconds,
      };
    }
    return c.json(body, err.statusCode as 400 | 401 | 403 | 404 | 409 | 410 | 429);
  }

  // ZodError = gagal parsing schema body/query dari route `c.req.valid()`
  // @hono/zod-openapi throw ZodError langsung (bukan AppError).
  // Ubah jadi VALIDATION_ERROR dengan details[] per field agar bentuk
  // envelope 100% konsisten dengan Section 13 api-base-stack.
  if (err && typeof (err as { name?: string }).name === 'string' && (err as { name: string }).name === 'ZodError') {
    const zerr = err as z.ZodError;
    // Pesan Zod (en-US, teknis) hanya untuk env non-prod. Di production
    // diganti generik supaya toast user tidak menyalahkan isian user
    // (bug app yang mengirim nilai ilegal tetap terbaca field-nya).
    const isProd = process.env.NODE_ENV === 'production';
    const details = zerr.issues
      .map((iss) => {
        const field = iss.path.length
          ? iss.path
              .map((p) => (typeof p === 'number' ? `[${p}]` : String(p)))
              .join('.')
              : iss.path[0]
                ? String(iss.path[0])
                : '__root__';
        return { field, message: isProd ? 'Terjadi kendala pada isian ini.' : iss.message };
      })
      .filter((d) => d.field !== '__root__' || d.message !== '');
    return c.json(
      {
        success: false as const,
        error_code: 'VALIDATION_ERROR',
        message: 'Beberapa isian belum sesuai, coba periksa lagi ya.',
        details,
      },
      400,
    );
  }

  // Kapasitas runtime habis (mis. batas subrequest Workers) - BUKAN bug
  // aplikasi. Dibedakan dari 500 supaya circuit breaker klien boleh pindah
  // tier; lihat shared/errors/infra-failure.ts.
  if (isCapacityFailure(err)) {
    logger.error({ err, request_id: c.get('requestId' as never) }, 'Upstream capacity failure');
    c.header('Retry-After', '5');
    return c.json(
      {
        success: false as const,
        error_code: 'UPSTREAM_CAPACITY',
        message: 'Lagi ramai nih, coba sebentar lagi ya.',
        details: null,
      },
      503,
    );
  }

  // Error tak terduga - jangan bocorkan detail internal ke client
  logger.error({ err, request_id: c.get('requestId' as never) }, 'Unhandled error');
  return c.json(
    {
      success: false as const,
      error_code: 'INTERNAL_ERROR',
      message: 'Ada masalah di server, coba sebentar lagi ya.',
      details: null,
    },
    500,
  );
};
