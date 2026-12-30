// NOTE: file ini TIDAK lagi memuat dotenv - .env hanya relevan di runtime
// Node (main.ts + script CLI yang meng-import 'dotenv/config' sendiri).
// Di Cloudflare Workers, entry src/worker.ts mengisi process.env dari
// bindings SEBELUM modul aplikasi di-import (lazy import).
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']),
  PORT: z.coerce.number().default(3000),

  // file:./local.db | libsql://… | https://… - bukan selalu URL HTTP (Zod url).
  DATABASE_URL: z
    .string()
    .min(1)
    .refine(
      (v) =>
        v.startsWith('file:') ||
        v.startsWith('libsql:') ||
        v.startsWith('http:') ||
        v.startsWith('https:'),
      { message: 'DATABASE_URL harus file:, libsql:, http:, atau https:' },
    ),
  // Wajib untuk Turso remote; kosong untuk file: lokal/test.
  DATABASE_AUTH_TOKEN: z.string().optional(),

  JWT_PRIVATE_KEY: z.string().min(1),
  JWT_PUBLIC_KEY: z.string().min(1),
  JWT_ACCESS_TOKEN_TTL: z.coerce.number().default(900), // 15 menit
  JWT_REFRESH_TOKEN_TTL: z.coerce.number().default(2592000), // 30 hari

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),

  // Email HTTP (Resend) - jalur utama di Cloudflare Workers (SMTP = TCP,
  // tidak tersedia). Kalau di-set, dipakai LEBIH DULU daripada SMTP
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  // resend | smtp. Kosong: Resend jika RESEND_API_KEY, else SMTP/log.
  MAIL_PROVIDER: z.string().optional(),

  CORS_ALLOWED_ORIGINS: z.string(), // comma-separated

  // Image provider - dipilih via IMAGE_PROVIDER (default 'imagekit',
  // lihat modules/image/infrastructure/image-storage.factory.ts).
  // Kredensial tetap per-provider: IMAGEKIT_* (bentuk kredensial tiap
  // provider memang beda - jangan dipaksa generik).
  // Tanpa kredensial: endpoint upload-token membalas 503
  // IMAGE_UPLOAD_UNAVAILABLE.
  IMAGE_PROVIDER: z.string().optional(),
  IMAGEKIT_PRIVATE_KEY: z.string().optional(),
  IMAGEKIT_PUBLIC_KEY: z.string().optional(),
  IMAGEKIT_URL_ENDPOINT: z.string().optional(), // mis. https://ik.imagekit.io/akun

  // Foto privat (Bejelujor) - Cloudinary type=authenticated.
  // Format cloudinary://<api_key>:<api_secret>@<cloud_name>. Secret, bukan [vars].
  // Kosong: endpoint foto privat membalas 503 CLOUDINARY_UNAVAILABLE.
  CLOUDINARY_URL: z.string().optional(),

  // Gambar publik (kata + avatar) - GitHub Contents API + jsDelivr.
  // Terpisah dari IMAGEKIT_* (laporan bug / bukti verifikator tetap ImageKit).
  // Tanpa kredensial: POST /api/v1/images dan avatar balas 503
  // PUBLIC_IMAGE_UPLOAD_UNAVAILABLE.
  PUBLIC_IMAGE_PROVIDER: z.string().optional(), // 'github' (satu-satunya hari ini)
  PUBLIC_IMAGE_GITHUB_TOKEN: z.string().optional(),
  PUBLIC_IMAGE_GITHUB_URL: z.url().optional(),

  // Leaderboard mingguan (CDN GitHub). Kosong = DB-only, publikasi dilewati.
  LEADERBOARD_GITHUB_URL: z.string().url().optional(),
  LEADERBOARD_GITHUB_TOKEN: z.string().optional(),

  // Audio pronunciation storage - pola sama IMAGE_PROVIDER.
  // Tanpa kredensial: endpoint upload audio balas 503
  // PRONUNCIACION_UPLOAD_UNAVAILABLE.
  PRONUNCIACION_PROVIDER: z.string().optional(), // 'github' (satu-satunya hari ini)
  PRONUNCIACION_GITHUB_TOKEN: z.string().optional(),
  PRONUNCIACION_GITHUB_URL: z.url().optional(),

  // Target repo backup (non-secret). Token trigger = PUBLIC_IMAGE_GITHUB_TOKEN
  // (fallback PRONUNCIACION_GITHUB_TOKEN) - PAT asset yang sudah ada, harus
  // punya Actions write di repo sqlite.
  SQLITE_BACKUP_GITHUB_URL: z.url().optional(),

  // KBBI lemma lookup.
  // Pola sama IMAGE_PROVIDER + IMAGEKIT_*: pilih provider, kredensial/URL
  // spesifik per vendor. Default provider = raf555.
  // KBBI_PROVIDER=none (atau kosong) → 503 LEMMA_DEFINITION_PROVIDER_UNAVAILABLE.
  KBBI_PROVIDER: z.string().optional(),
  RAF555_BASE_URL: z.string().optional(), // default https://kbbi.raf555.dev di factory
  LEMMA_DEFINITION_CACHE_TTL_SECONDS: z.coerce.number().default(3600),

  // Unsplash / Pixabay - latar kartu share.
  // Tanpa key → provider terkait degraded (items []).
  UNSPLASH_ACCESS_KEY: z.string().optional(),
  PIXABAY_API_KEY: z.string().optional(),
  SHARE_BACKGROUNDS_CACHE_TTL_SECONDS: z.coerce.number().default(86_400),

  // Firebase Cloud Messaging (opsional). Tanpa ketiganya → push no-op.
  // Private key PEM: di Workers lewat `wrangler secret put FIREBASE_PRIVATE_KEY`
  // (boleh pakai \\n untuk newline).
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),

  // Trafik Web console (GA4 Data API + Search Console API), opsional.
  // Satu service account untuk keduanya; tanpa kredensial → status
  // not_configured di GET /api/v1/admin/web-analytics/*, API tidak crash.
  // Private key PEM boleh pakai \\n. GA4_PROPERTY_ID = angka, bukan G-XXXX.
  GOOGLE_ANALYTICS_SA_EMAIL: z.string().optional(),
  GOOGLE_ANALYTICS_SA_PRIVATE_KEY: z.string().optional(),
  GA4_PROPERTY_ID: z.string().optional(),
  SEARCH_CONSOLE_SITE_URL: z.string().optional(), // sc-domain:sambasku.com | https://sambasku.com/
  GA4_CACHE_TTL_SECONDS: z.coerce.number().default(1800),
  SEARCH_CONSOLE_CACHE_TTL_SECONDS: z.coerce.number().default(21_600),
  // Statistik Play Console (export CSV GCS), opsional. Satu service account
  // dengan GA4; kosong = status not_configured di GET /admin/play-analytics/*.
  PLAY_STATS_GCS_BUCKET: z.string().optional(),
  PLAY_STATS_GCS_PREFIX: z.string().optional(),
  PLAY_CACHE_TTL_SECONDS: z.coerce.number().default(21_600),
  // Analitik notifikasi (FCM Data API + event GA4 mobile), opsional.
  // Delivery pakai kredensial FIREBASE_*; open rate pakai service account
  // GA4 + property GA4 yang ter-link ke project Firebase mobile.
  // Kosong = property web (GA4_PROPERTY_ID) dipakai.
  MOBILE_GA4_PROPERTY_ID: z.string().optional(),
  FCM_CACHE_TTL_SECONDS: z.coerce.number().default(3_600),
  // Data palsu untuk preview UI lokal; diabaikan saat NODE_ENV=production.
  WEB_ANALYTICS_FAKE: z
    .string()
    .optional()
    .transform((v) => ['true', '1', 'yes'].includes((v ?? '').trim().toLowerCase())),

  APP_URL: z.url().default('http://localhost:5173'), // legacy; prefer WEB_APP_URL
  // Basis link user-facing (email reset / hapus akun / deep link HTTPS).
  // Harus domain web publik (sambasku.com), BUKAN host API, supaya
  // Universal Links / App Links membuka app. Kosong = fallback APP_URL.
  WEB_APP_URL: z.url().optional(),

  // Domain cookie refresh_token. Kosong (dev/test) = host-only seperti semula.
  // Di production diisi `.sambasku.com` supaya browser mengirim cookie ke SEMUA
  // tier API (api./deno./render.), jadi sesi console tidak putus saat circuit
  // breaker pindah tier. Wajib identik di ketiga tier.
  // String kosong dinormalkan ke undefined: `Domain=` bukan atribut yang sah,
  // dan wrangler.toml [vars] tidak bisa "tidak men-set" sebuah kunci.
  REFRESH_COOKIE_DOMAIN: z
    .string()
    .transform((v) => (v.trim() === '' ? undefined : v.trim()))
    .optional(),

  // Web OAuth client ID (publik, bukan secret). Flutter serverClientId harus
  // SAMA supaya klaim `aud` ID token cocok. Kosong = fitur mati (503
  // GOOGLE_AUTH_UNAVAILABLE), API tidak crash.
  GOOGLE_CLIENT_ID: z.string().optional(),

  // GitHub OAuth: Client ID publik (dokumentasi / enable flag).
  // Kosong = POST /api/v1/auth/github → 503 GITHUB_AUTH_UNAVAILABLE.
  // Verifikasi memakai access_token ke api.github.com (bukan JWKS).
  GITHUB_CLIENT_ID: z.string().optional(),
  // Secret hanya untuk tukar authorization code (mobile AppAuth).
  // Access-token path (Bruno/SDK) tidak butuh secret.
  GITHUB_CLIENT_SECRET: z.string().optional(),

  // Facebook Login: App ID publik + App Secret (secret). Flutter
  // FACEBOOK_APP_ID_* harus SAMA dengan App ID env matching. Salah satu
  // kosong = POST /api/v1/auth/facebook → 503 FACEBOOK_AUTH_UNAVAILABLE.
  FACEBOOK_APP_ID: z.string().optional(),
  FACEBOOK_APP_SECRET: z.string().optional(),

  // Sign in with Apple: bundle ID native iOS (= aud identity token).
  // Kosong = POST /api/v1/auth/apple → 503 APPLE_AUTH_UNAVAILABLE.
  APPLE_CLIENT_ID: z.string().optional(),
  // Secret untuk client_secret JWT + /auth/revoke saat hapus akun (5.1.1(v)).
  // docs/env/apple_siwa/README.md. Kosong = revoke dilewati (dev lokal).
  APPLE_TEAM_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: z.string().optional(),

  // Gateway OpenWA (self-hosted). Kosong = kirim WA no-op.
  // BASE_URL tanpa garis miring akhir. API key = role operator.
  OPENWA_BASE_URL: z.url().optional(),
  OPENWA_API_KEY: z.string().optional(),
  OPENWA_SESSION_ID: z.string().optional(),
  OPENWA_GROUP_JID: z.string().optional(),

  // Supabase keep-alive + ping manual dari console (System > Supabase).
  // Satu project aktif sekarang; baris log tetap bawa kolom env (default
  // 'staging') buat pembeda bila nanti ada project kedua. URL = subdomain
  // .supabase.co, key = publishable/anon (bukan service_role). Kosong =
  // POST /api/v1/admin/system/supabase/ping → 503 SUPABASE_PING_UNAVAILABLE.
  SUPABASE_URL: z.url().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  // Secret/service key untuk mirror chat ke Supabase (SoT tetap Turso).
  // Jangan expose ke mobile. Kosong = mirror skip; kirim tetap OK di Turso.
  SUPABASE_SECRET_KEY: z.string().optional(),

  // LiveKit voice room (voice.sambasku.com). Kosong = POST /voice/token → 503.
  // TURN embedded di LiveKit - client tidak mint kredensial manual.
  LIVEKIT_URL: z.string().url().optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),
  LIVEKIT_ROOM_NAME: z.string().optional(),

  // Relay Bejanjang Lok. Kosong = pakai default flavor. Lokal tanpa default:
  // POST /bejanjang-lok/ticket → 503, game tetap jalan offline.
  BEJANJANG_RELAY_URL: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().url().optional(),
  ),

  // App URL for the API service (Cloudflare Workers custom domain) - sama
  // dengan APP_URL di atas (legacy). Tidak ada definisi kedua.

  // Gate write: JWT wajib punya claim `azp` (api_clients.client_id).
  // false (default) = grace / backward-compat: token tanpa azp masih lolos
  //   (legacy_map). true = ketat → CLIENT_REQUIRED.
  // Bukan app_settings: cutover lewat redeploy, bukan toggle Console.
  OAUTH_REQUIRE_AZP: z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v.trim() === '') return false;
      const n = v.trim().toLowerCase();
      return n === 'true' || n === '1' || n === 'yes';
    }),

  // Lampiran bukti cashflow: R2 privat lewat S3 API. Provider kosong atau kredensial
  // belum lengkap = 503 CASHFLOW_FILE_UNAVAILABLE. Batas ukuran per file (MB):
  // Node 100, Workers 25 (lihat wrangler.toml [vars]).
  CASHFLOW_FILE_PROVIDER: z.string().optional(),
  R2_S3_ENDPOINT: z.string().optional(), // https://<account-id>.r2.cloudflarestorage.com
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  CASHFLOW_R2_BUCKET: z.string().optional(),
  CASHFLOW_MAX_FILE_MB: z.coerce.number().int().positive().max(100).default(100),

  // Identitas deploy (bake saat image build / wrangler --var). Kosong =
  // lokal/dev → response meta pakai "unknown". Bukan secret.
  GIT_SHA: z
    .string()
    .optional()
    .transform((v) => {
      const t = (v ?? '').trim();
      return t === '' ? undefined : t;
    }),

  /** Seed deterministik board tantangan harian Merangkai (WIB). */
  MERANGKAI_DAILY_SECRET: z.string().min(8).optional(),
});

const parsed = envSchema.parse(process.env);

const gitShaFull = parsed.GIT_SHA ?? 'unknown';

export const env = {
  ...parsed,
  CORS_ALLOWED_ORIGINS: parsed.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()),
  /** Domain web publik untuk email + deep link. Fallback APP_URL. */
  webAppUrl: parsed.WEB_APP_URL ?? parsed.APP_URL,
  /** Full commit SHA (atau "unknown" lokal). */
  gitShaFull,
  /** Short 7 char - cocok dengan tag GHCR `sha-…`. */
  gitSha: gitShaFull === 'unknown' ? 'unknown' : gitShaFull.slice(0, 7),
  /** URL wss relay. Bukan secret. Kosong di lokal/test kalau env tidak diisi. */
  bejanjangRelayUrl:
    parsed.BEJANJANG_RELAY_URL ??
    (parsed.NODE_ENV === 'production'
      ? 'wss://relay.sambasku.com'
      : parsed.NODE_ENV === 'staging'
        ? 'wss://relay-sambasku.iamutaki.com'
        : ''),
};

// Aplikasi CRASH saat start kalau ada env wajib yang hilang/salah format
// - lebih baik gagal cepat di awal daripada error tak jelas di production.
// Dilarang akses `process.env` langsung di file manapun selain file ini.
