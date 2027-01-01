import "server-only";
// Work that goes on after it was started: a map scan, a crawl and a deep audit. The chat moves it along piece by piece, the way the tool's
// own page does, and says what came of it. When the chat is closed the cron and the worker go on with scans and crawls; the checks of a deep audit wait.
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "@/lib/auth";
import { deepStep } from "@/lib/gmb/deep/run";
import { stepScan, stopScan } from "@/lib/gmb/grid/run";
import { myRanks, rankStats, rankText } from "@/lib/gmb/grid/stats";
import { stepRun } from "@/lib/site-audit/run";
import { self } from "./plan";
import type { Step } from "./types";

export type Went = Pick<Step, "state"> & Partial<Pick<Step, "done" | "total" | "result" | "error" | "pause">>;
const GONE: Went = { state: "failed", error: "It was deleted in its tool." };

/** How each search did, in one line per search. */
async function ranks(scanId: string): Promise<string> {
  const rows = await db.select().from(t.gridResults).where(eq(t.gridResults.scanId, scanId)).orderBy(t.gridResults.position);
  return rows.map((r) => {
    const s = rankStats(myRanks(r.data));
    return !s.measured ? `"${r.keyword}" could not be measured.` : !s.pins ? `"${r.keyword}": not in the first 20 at any of the ${s.measured} points.` : `"${r.keyword}": average rank ${rankText(s.avg)}, in the top 3 at ${s.top3} of ${s.measured} points.`;
  }).join(" ");
}

async function scan(id: string): Promise<Went> {
  const p = await stepScan(id, 8_000);
  if (!p) return GONE;
  const done = p.keywords.reduce((n, k) => n + k.done, 0), total = p.keywords.reduce((n, k) => n + k.total, 0);
  return p.status === "done" ? { state: "done", done, total, result: await ranks(id) } : { state: "working", done, total, pause: p.wait };
}

async function crawl(id: string): Promise<Went> {
  const R = t.siteRuns, [now] = await db.select({ phase: R.phase }).from(R).where(eq(R.id, id));
  // the speed test takes up to a minute; everything else is done in short pieces, so the chat shows how far it is
  await stepRun(id, Date.now() + (now?.phase === "speed" ? 57_000 : 22_000));
  const [r] = await db.select({ status: R.status, read: R.pagesCrawled, left: R.pagesQueued, most: R.maxPages, score: R.score, error: R.error, found: R.findings }).from(R).where(eq(R.id, id));
  if (!r) return GONE;
  const total = Math.max(1, Math.min(r.most, r.read + r.left)), pages = r.read === 1 ? "1 page" : `${r.read.toLocaleString("en")} pages`;
  if (r.status === "failed") return { state: "failed", error: r.error || "The website could not be read." };
  if (r.status === "done") return { state: "done", done: r.read, total: r.read || 1, result: `${pages} read.${r.score === null ? "" : ` Website health: ${r.score} of 100.`} ${r.found.length ? `${r.found.length === 1 ? "1 kind of problem" : `${r.found.length} kinds of problems`} to look at.` : "No problems found."}` };
  return { state: "working", done: r.read, total };
}

/** The checks and the scan take turns: even pieces do one, odd pieces the other. */
async function deep(u: CurrentUser, id: string, turn: number): Promise<Went> {
  const p = await deepStep(id, self(u), turn % 2 ? "scan" : "checks");
  if (!p) return GONE;
  const points = p.scan?.keywords ?? [], all = points.reduce((n, k) => n + k.total, 0) + (p.checks?.steps.length ?? 0), did = points.reduce((n, k) => n + k.done, 0) + (p.checks ? p.checks.steps.length - p.checks.pending.length : 0);
  return p.done ? { state: "done", done: all, total: all, result: "The deep audit is ready, with what to fix first." } : { state: "working", done: did, total: Math.max(1, all), pause: p.checks?.pending.length ? 0 : p.scan?.wait ?? 0 };
}

export async function follow(u: CurrentUser, step: Step): Promise<Went> {
  const id = step.job!, went = await (step.kind === "scan" ? scan(id) : step.kind === "crawl" ? crawl(id) : deep(u, id, (step.turns ?? 0) + 1));
  // nothing moved: the tool's own page or the worker has it, so look again a little later
  return went.state === "working" && went.done === step.done ? { ...went, pause: Math.max(3, went.pause ?? 0) } : went;
}
/** Stop was pressed: a map scan ends, so it uses no more credits. */
export async function halt(step: Step): Promise<void> { if (step.kind === "scan" && step.job) await stopScan(step.job); }
