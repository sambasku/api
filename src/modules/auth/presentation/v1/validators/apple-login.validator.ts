import { z } from 'zod';
import { consentItemSchema } from '@/modules/legal/presentation/v1/validators/legal.validator';
import { loginResponseSchema } from './login.validator';

export const appleProfileSchema = z
  .object({
    given_name: z.string().max(100).optional(),
    family_name: z.string().max(100).optional(),
  })
  .optional();

export const appleLoginSchema = z.object({
  identity_token: z.string().min(1, 'Token Apple wajib diisi'),
  client_type: z.enum(['web', 'mobile']).default('web'),
  client_id: z.string().min(1).max(100).optional(),
  profile: appleProfileSchema,
  consents: z.array(consentItemSchema).max(4).optional(),
});

export type AppleLoginBody = z.infer<typeof appleLoginSchema>;

export { loginResponseSchema as appleLoginResponseSchema };