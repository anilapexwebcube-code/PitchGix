// One run of the sending engine: check inboxes, send what is due, close finished campaigns.
// Called by /api/cron (serverless hosting, triggered by a cron service) or by the long-running worker.
// A lease row in the settings table makes sure only one run happens at a time, on any hosting.
import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { sendTick, completeFinishedCampaigns } from "./send";

/** Removes ended sessions, old failed-sign-in counters and Ask box history older than 90 days. */
async function pruneAuth() {
  await pool().query(`DELETE FROM sessions WHERE expires_at < now() OR last_seen_at < now() - interval '24 hours'`);
  await pool().query(`DELETE FROM auth_attempts WHERE first_at < now() - interval '1 day' AND (locked_until IS NULL OR locked_until < now())`);
  // Ask box history (client messages from other channels) is kept for 90 days
  await pool().query(`DELETE FROM desk_queries WHERE created_at < now() - interval '90 days'`);
  if (await mailReady()) await pruneFiles();
}
import { syncTick } from "./sync";
import { sendDueDrafts } from "../webmail/drafts";
import { pruneFiles } from "../webmail/files";
import { mailReady } from "../webmail/ready";
import { wakeSnoozed } from "../webmail/threads";
import { feedTick } from "../webmail/box";
import { checkSpamTests } from "../webmail/spam-test";
import { getSettings } from "../settings";

const KEY = "engine";
export type EngineState = { leaseUntil?: string; lastTickAt?: string; lastSource?: string; lastSummary?: string; lastError?: string };

type Log = (m: string) => void;

/** Takes the run lease unless another run holds an unexpired one. Exported for the self-test. */
export async function takeLease(seconds: number, key = KEY): Promise<boolean> {
  await db.execute(sql`INSERT INTO settings (key, value) VALUES (${key}, '{}'::jsonb) ON CONFLICT (key) DO NOTHING`);
  const r = await db.execute(sql`
    UPDATE settings SET value = value || jsonb_build_object('leaseUntil', to_jsonb(now() + make_interval(secs => ${seconds}))), updated_at = now()
    WHERE key = ${key} AND (value->>'leaseUntil' IS NULL OR (value->>'leaseUntil')::timestamptz < now())
    RETURNING key`);
  return r.rows.length > 0;
}

export async function finish(patch: EngineState, key = KEY) {
  await db.execute(sql`
    UPDATE settings SET value = (value - 'leaseUntil') || ${JSON.stringify(patch)}::jsonb, updated_at = now() WHERE key = ${key}`);
}

export type TickResult = { ran: boolean; sent: number; synced: number; ms: number; note?: string; error?: string };

/**
 * @param budgetMs stop starting new work after this long (serverless requests have a time limit)
 */
export async function runTick(opts: { source: string; budgetMs: number; log?: Log }): Promise<TickResult> {
  const started = Date.now();
  const lines: string[] = [];
  const log: Log = (m) => { lines.push(m); opts.log?.(m); };
  if (!(await takeLease(Math.ceil(opts.budgetMs / 1000) + 30))) {
    return { ran: false, sent: 0, synced: 0, ms: Date.now() - started, note: "Another run is in progress" };
  }
  const deadline = started + opts.budgetMs;
  let sent = 0, synced = 0, error: string | undefined;
  try {
    // inboxes first: someone who replied or asked to stop must not get the follow-up that is due now.
    // At most half the time, so many or slow inboxes cannot hold up sending.
    synced = await syncTick(log, started + opts.budgetMs / 2);
    // emails people planned, and snoozed conversations. A problem here must not stop the campaigns.
    try {
      await wakeSnoozed();
      await checkSpamTests();
      sent += await sendDueDrafts(log, started + opts.budgetMs * 0.7);
    } catch (e) { log("[inbox] failed: " + ((e as Error).stack || e)); }
    // send passes until nothing more is due or time runs short (mailbox gaps usually allow one per mailbox)
    while (Date.now() < deadline - 8_000) {
      const n = await sendTick(log, deadline - 8_000);
      sent += n;
      if (!n) break;
    }
    // the inboxes that did not fit in the first half
    if (Date.now() < deadline - 10_000) synced += await syncTick(log, deadline - 5_000);
    await completeFinishedCampaigns();
    // all mail of the mailboxes whose owner switched it on: whatever time is left
    try { await feedTick((await getSettings()).inboxSyncMinutes, deadline - 4_000); } catch (e) { log("[all mail] failed: " + ((e as Error).stack || e)); }
    await pruneAuth();
  } catch (e) {
    error = (e as Error).message || String(e);
    log("[tick] failed: " + ((e as Error).stack || e));
  } finally {
    await finish({
      lastTickAt: new Date().toISOString(), lastSource: opts.source,
      lastSummary: `${sent} sent, ${synced} replies/bounces found, ${Math.round((Date.now() - started) / 100) / 10}s`,
      lastError: error ?? "",
    }).catch((e) => console.error("[tick] could not record the run", e));
  }
  return { ran: true, sent, synced, ms: Date.now() - started, error };
}

/** Last run of the engine, for the status shown in the app. */
export async function engineState(): Promise<EngineState> {
  const r = await db.execute<{ value: EngineState }>(sql`SELECT value FROM settings WHERE key = ${KEY}`);
  return r.rows[0]?.value ?? {};
}

/** Healthy when the engine ran within the last `minutes`. */
export function engineHealthy(s: EngineState, minutes = 10, now = Date.now()): boolean {
  return !!s.lastTickAt && now - new Date(s.lastTickAt).getTime() < minutes * 60_000;
}
