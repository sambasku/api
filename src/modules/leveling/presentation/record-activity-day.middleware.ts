import { createMiddleware } from 'hono/factory';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { scheduleAuthenticatedSideEffect } from '@/shared/middlewares/authenticate.middleware';
import type { AppVariables } from '@/shared/types';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/** Urusan akun, perangkat, dan konfigurasi: bukan aktivitas. */
const EXCLUDED_AREA =
  /^\/api\/v1\/(auth|device|notifications|app-engagement|legal|geo|share|baleho|me|users\/me|admin\/(system|email))(\/|$)/;

/** Dikirim otomatis oleh klien saat membuka layar: bukan aktivitas. */
const PASSIVE_ACTION = /\/(view|views|access-click|ping)$/;

/** Default = dihitung, supaya fitur baru otomatis menyalakan streak. */
export function countsAsActivity(method: string, path: string): boolean {
  return (
    WRITE_METHODS.has(method) &&
    !EXCLUDED_AREA.test(path) &&
    !PASSIVE_ACTION.test(path)
  );
}

/** Aksi tulis sukses oleh user login = hari ini aktif di streak-nya. */
export function createRecordActivityDayMiddleware(
  markActivityDay: (userId: string) => Promise<void>,
) {
  return createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    await next();
    if (!c.res.ok || !countsAsActivity(c.req.method, c.req.path)) return;
    const userId = c.get('user')?.user_id;
    if (!userId || userId === ANONIM_USER_ID) return;
    scheduleAuthenticatedSideEffect(c, () => markActivityDay(userId));
  });
}
