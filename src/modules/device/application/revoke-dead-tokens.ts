import type { DeviceTokenRepository } from '../domain/repositories/device-token.repository';
import type { PushSendResult } from './ports/push-sender.port';

/**
 * Cabut token yang dinyatakan mati oleh FCM. Best-effort: gagal bersih-bersih
 * tidak boleh terlihat sebagai push yang gagal.
 */
export async function revokeDeadTokens(
  repo: Pick<DeviceTokenRepository, 'revokeByFcmTokens'>,
  result: Pick<PushSendResult, 'unregistered'>,
): Promise<void> {
  if (result.unregistered.length === 0) return;
  try {
    await repo.revokeByFcmTokens(result.unregistered);
  } catch (err) {
    // console.* agar tidak import logger→env (unit test aman). Token tidak
    // dilog; pesan error DB bisa memuat parameter query, jadi cukup namanya.
    console.warn(
      JSON.stringify({
        level: 'warn',
        time: new Date().toISOString(),
        msg: 'cabut token FCM mati gagal',
        count: result.unregistered.length,
        error: err instanceof Error ? err.name : 'unknown',
      }),
    );
  }
}
