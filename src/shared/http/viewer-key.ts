import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import {
  clientIpKey,
  normalizedDeviceId,
} from '@/shared/middlewares/rate-limit.middleware';

/** Identitas progress anonim/login: u: > d: > ip: */
export function viewerKey(c: Context<{ Variables: AppVariables }>): string {
  const userId = c.get('user')?.user_id;
  if (userId) return `u:${userId}`;
  const deviceId = normalizedDeviceId(c);
  if (deviceId) return `d:${deviceId}`;
  return `ip:${clientIpKey(c)}`;
}