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

/** Cron: lanjutkan campaign sending + jalankan scheduled yang sudah due. */
  async scheduled(
    _controller: { cron: string; scheduledTime: number },
    env: Env,
    _ctx: { waitUntil: (p: Promise<unknown>) => void },
  ): Promise<void> {
    // #472 Phase 0: ukur durasi tick untuk budget cron FYP (hapus bila tidak perlu).
    const tickStartedAt = Date.now();
    let m: AppModule;
    try {
      m = await loadApp(env);
    } catch (error) {
      // Transient Turso/network saat cold-start module load tidak boleh jadi
      // unhandled exception cron; tick berikutnya retry (appPromise sudah di-clear).
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'scheduled loadApp failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return;
    }

    try {
      const result = await m.runDueNotificationCampaigns();
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'notification campaign cron done',
          processed: result.processed,
        }),
      );
    } catch (error) {
      // Transient DB/network error (Turso HTTP) tidak boleh jadi unhandled
      // exception tiap tick cron; tick berikutnya otomatis retry (idempoten).
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'notification campaign cron failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    // Scan achievement (due-check 6 jam di use case). Kegagalan scan tidak
    // boleh menghentikan cron lain - ditangkap terpisah.
    try {
      const result = await m.runDueAchievementScan();
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'achievement scan cron done',
          scanned: result.scanned,
          awarded: result.awarded,
          ran: result.ran,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'achievement scan cron failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    try {
      const result = await m.runDueLeaderboardJobs();
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'leaderboard cron done',
          refreshed: result.refreshed,
          finalized: result.finalized,
          finalized_week_ids: result.finalizedWeekIds,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'leaderboard cron failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    try {
      const result = await m.runDueStreakReminder();
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'streak reminder cron done',
          ran: result.ran,
          sent: result.sent,
          reason: result.reason ?? null,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'streak reminder cron failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    try {
      const result = await m.runDueBalehoRelease();
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'baleho release cron done',
          cancelled: result.cancelled,
          expired: result.expired,
          endingSoonNotified: result.endingSoonNotified,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'baleho release cron failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    try {
      const result = await m.runDueHotViewedSlotsSync();
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'hot viewed slots sync cron done',
          ran: result.ran,
          pruned: result.pruned,
          recorded: result.recorded,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'hot viewed slots sync cron failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    try {
      const result = await m.runDueJinyeCirclePurge();
      console.log(
        JSON.stringify({
          level: 'info',
          msg: 'jinye circle purge cron done',
          deleted: result.deleted,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'jinye circle purge cron failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'scheduled tick done',
        durationMs: Date.now() - tickStartedAt,
      }),
    );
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
