import { snippetActivityBody } from '@/modules/activity/application/utils/activity-body-snippet';

/** Payload beku timeline profil. Beranda `all` tidak menayangkan event ini. */
export function bekesahCreatedPayload(input: {
  plain: string;
  imageCount: number;
  locationLabel: string | null;
  hasLocation: boolean;
}): string {
  if (input.plain) return snippetActivityBody(input.plain, 120);
  if (input.imageCount > 0) return 'Foto';
  if (input.locationLabel) return snippetActivityBody(input.locationLabel, 120);
  if (input.hasLocation) return 'Lokasi';
  return 'Bekesah';
}
