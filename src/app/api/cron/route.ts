// Runs the sending engine once. Called every few minutes by a cron service (cron-job.org, Vercel Cron, ...).
// Auth: "Authorization: Bearer <CRON_SECRET>" (what Vercel Cron sends) or ?key=<CRON_SECRET>.
import crypto from "node:crypto";
import { after, connection } from "next/server";
import { env } from "@/lib/env";
import { runTick } from "@/lib/engine/tick";
import { gridTick } from "@/lib/gmb/grid/run";
import { asksTick } from "@/lib/gmb/asks/work";
import { healthTick } from "@/lib/gmb/birdeye/health";
import { rankTick } from "@/lib/gmb/rank/work";
import { calendarTick, pictureTick } from "@/lib/gmb/posts/work";
import { reviewsTick } from "@/lib/gmb/reviews/work";
import { userStatsTick } from "@/lib/users/stats";
import { widgetTick } from "@/lib/gmb/widget/run";
import { siteAuditTick } from "@/lib/site-audit/run";
import { domainTick } from "@/lib/share-links/domain";
import { creditsTick } from "@/lib/link-building/credit-orders";

export const maxDuration = 60;

function authorized(req: Request): boolean {
  const secret = env.cronSecret;
  if (secret.length < 16) return false;
  const header = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const given = header || new URL(req.url).searchParams.get("key") || "";
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handle(req: Request) {
  await connection();
  if (!env.cronSecret || env.cronSecret.length < 16) {
    return Response.json({ ok: false, error: "CRON_SECRET is not set (at least 16 characters)." }, { status: 503 });
  }
  if (!authorized(req)) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  // stay well inside the 60 s function limit and cron-job.org's 30 s request timeout
  const started = Date.now();
  const r = await runTick({ source: "cron", budgetMs: 25_000 });
  // grid scans work in what is left of the minute, after the cron service has its answer
  after(async () => {
    // site audit crawls read pages alongside (both mostly wait on other servers)
    await Promise.all([
      gridTick(Math.min(started + 42_000, Date.now() + 25_000)).catch((e) => console.error("[grid] tick", e)),
      creditsTick(started + 44_000).catch((e) => console.error("[credits] tick", e)),
      siteAuditTick(started + 44_000).catch((e) => console.error("[site audit] tick", e)),
      reviewsTick(started + 44_000).catch((e) => console.error("[reviews] tick", e)),
      healthTick(started + 44_000).catch((e) => console.error("[birdeye] tick", e)),
      rankTick(started + 48_000).catch((e) => console.error("[rank] tick", e)),
      domainTick(started + 50_000).catch((e) => console.error("[report domain] tick", e)),
      asksTick(started + 50_000).catch((e) => console.error("[get reviews] tick", e)),
      calendarTick(started + 50_000).catch((e) => console.error("[posts] tick", e)),
      pictureTick(started + 56_000).catch((e) => console.error("[posts] picture", e)),
    ]);
    // audit widget requests: free reports and full audits move on, and are emailed when done
    await widgetTick(started + 52_000).catch((e) => console.error("[audit widget] tick", e));
    await userStatsTick(started + 55_000).catch((e) => console.error("[users] tick", e));
  });
  return Response.json({ ok: !r.error, ...r }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
