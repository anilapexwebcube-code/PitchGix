// Background worker for a server or PC: runs the sending engine every 10 seconds.
// Run exactly one worker per database:  npm run worker
import { loadEnv } from "../src/lib/env";
loadEnv();

const { runTick } = await import("../src/lib/engine/tick");
const { gridTick } = await import("../src/lib/gmb/grid/run");
const { widgetTick } = await import("../src/lib/gmb/widget/run");
const { reviewsTick } = await import("../src/lib/gmb/reviews/work");
const { asksTick } = await import("../src/lib/gmb/asks/work");
const { healthTick } = await import("../src/lib/gmb/birdeye/health");
const { rankTick } = await import("../src/lib/gmb/rank/work");
const { calendarTick, pictureTick } = await import("../src/lib/gmb/posts/work");
const { siteAuditTick } = await import("../src/lib/site-audit/run");
const { creditsTick } = await import("../src/lib/link-building/credit-orders");
const { userStatsTick } = await import("../src/lib/users/stats");
const { domainTick } = await import("../src/lib/share-links/domain");
const { pool } = await import("../src/db");

const log = (msg: string) => console.log(new Date().toISOString(), msg);
const EVERY_MS = 10_000;

let running = true;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// one worker at a time: a Postgres advisory lock held for the life of this process
// (runs from a cron service are kept apart by the engine's own lease)
const lockClient = await pool().connect();
const { rows } = await lockClient.query("SELECT pg_try_advisory_lock(727001) AS ok");
if (!rows[0].ok) {
  log("[worker] another worker is already running against this database - exiting.");
  process.exit(1);
}

async function loop() {
  while (running) {
    try {
      const r = await runTick({ source: "worker", budgetMs: 50_000, log });
      if (r.error) log("[tick] " + r.error);
    } catch (e) { log("[tick] failed: " + ((e as Error).stack || e)); }
    try { await gridTick(Date.now() + 20_000); }
    catch (e) { log("[grid] failed: " + ((e as Error).stack || e)); }
    try { await widgetTick(Date.now() + 20_000); }
    catch (e) { log("[audit widget] failed: " + ((e as Error).stack || e)); }
    try { await siteAuditTick(Date.now() + 40_000); }
    catch (e) { log("[site audit] failed: " + ((e as Error).stack || e)); }
    try { await reviewsTick(Date.now() + 30_000); }
    catch (e) { log("[reviews] failed: " + ((e as Error).stack || e)); }
    try { await healthTick(Date.now() + 30_000); }
    catch (e) { log("[birdeye] failed: " + ((e as Error).stack || e)); }
    try { await rankTick(Date.now() + 40_000); }
    catch (e) { log("[rank] failed: " + ((e as Error).stack || e)); }
    try { await asksTick(Date.now() + 30_000); }
    catch (e) { log("[get reviews] failed: " + ((e as Error).stack || e)); }
    try { await calendarTick(Date.now() + 40_000); await pictureTick(Date.now() + 60_000); }
    catch (e) { log("[posts] failed: " + ((e as Error).stack || e)); }
    try { await domainTick(Date.now() + 30_000); }
    catch (e) { log("[report domain] failed: " + ((e as Error).stack || e)); }
    try { await creditsTick(Date.now() + 20_000); }
    catch (e) { log("[credits] failed: " + ((e as Error).stack || e)); }
    try { await userStatsTick(Date.now() + 20_000); }
    catch (e) { log("[users] failed: " + ((e as Error).stack || e)); }
    await sleep(EVERY_MS);
  }
}

async function shutdown() {
  if (!running) return;
  running = false;
  log("[worker] stopping ...");
  lockClient.release();
  await pool().end().catch(() => {});
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

log("[worker] started");
void loop();
