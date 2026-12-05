export type SignableParams = Record<string, string | number | boolean | undefined>;

/**
 * Tanda tangan API Cloudinary: param (tanpa file, api_key, resource_type,
 * cloud_name) diurutkan, digabung `k=v&k=v`, ditambah api_secret, lalu SHA-1 hex.
 * `crypto.subtle` tersedia di Node 20 dan Workers.
 */
export async function signCloudinaryParams(params: SignableParams, apiSecret: string): Promise<string> {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${String(params[k])}`)
    .join('&');
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(toSign + apiSecret));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
