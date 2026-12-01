import type { ConsentDocumentType } from '@/modules/legal/domain/entities/user-consent.entity';
import type { AppleProfileInput } from '../ports/apple-token-verifier.port';

export interface AppleLoginDto {
  identityToken: string;
  profile?: AppleProfileInput;
  /** Persetujuan legal - wajib untuk akun baru (mode enforce). */
  consents?: Array<{ documentType: ConsentDocumentType; documentVersion: string }>;
}