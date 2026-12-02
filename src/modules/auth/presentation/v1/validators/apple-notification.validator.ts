import { z } from 'zod';

export const appleNotificationSchema = z.object({
  payload: z.string().min(1, 'Payload notifikasi Apple wajib diisi'),
});

export type AppleNotificationBody = z.infer<typeof appleNotificationSchema>;

export const appleNotificationResponseSchema = z.object({
  success: z.literal(true),
});