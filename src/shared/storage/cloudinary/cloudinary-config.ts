export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

const URL_PATTERN = /^cloudinary:\/\/([^:@\s]+):([^@\s]+)@([^/\s]+)$/;

/**
 * Parse `cloudinary://<api_key>:<api_secret>@<cloud_name>`.
 * Kosong = null (belum dikonfigurasi). Format salah atau masih placeholder
 * dashboard (`<your_api_key>`) = throw saat boot, supaya tidak gagal diam-diam.
 */
export function parseCloudinaryUrl(raw: string | undefined): CloudinaryConfig | null {
  const value = raw?.trim() ?? '';
  if (value === '') return null;
  const match = URL_PATTERN.exec(value);
  if (!match || /[<>]/.test(value)) {
    throw new Error(
      'CLOUDINARY_URL tidak valid - format cloudinary://<api_key>:<api_secret>@<cloud_name> dengan nilai asli',
    );
  }
  const [, apiKey, apiSecret, cloudName] = match;
  return { cloudName: cloudName!, apiKey: apiKey!, apiSecret: apiSecret! };
}
