// Entry CLOUDFLARE WORKERS - pasangan runtime untuk main.ts (Node).
// Dua entry berbagi satu composition root (app.ts) tanpa perubahan.
//
// Pola: LAZY IMPORT. app.ts (dan env.ts/client.ts di dalamnya) membaca
// process.env saat module load - di Workers, env datang dari BINDINGS,
// jadi isi process.env dulu (via nodejs_compat), baru import aplikasi.
// Satu kali per isolate; isolate dipakai ulang antar request.

/** Bindings wrangler.toml: [vars] + secrets */
interface Env {
  [key: string]: unknown;
}

// Tipe `app` via import type-only (dihapus saat build - runtime tetap lazy)
type AppModule = typeof import('./app');

let appPromise: Promise<AppModule> | null = null;

function loadApp(env: Env): Promise<AppModule> {
  if (!appPromise) {
    appPromise = bootstrap(env)
      .then(() => import('./app'))
      .catch((err) => {
        // Jangan cache rejected promise - tick/request berikutnya boleh retry.
        // Catatan: kalau evaluasi modul gagal (top-level throw), ES module
        // registry tetap errored; soft-fail PRAGMA di client.ts yang mencegah itu.
        appPromise = null;
        throw err;
      });
  }
  return appPromise;
}

export default {
  fetch(request: Request, env: Env, ctx: unknown): Promise<Response> {
    return loadApp(env).then((m) => m.app.fetch(request as never, env as never, ctx as never));
  },
};

/** bindings string → process.env, SEBELUM app di-import */
async function bootstrap(env: Env): Promise<void> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') vars[key] = value;
  }
  Object.assign(process.env, vars);
}
