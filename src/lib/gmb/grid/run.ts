// Runs grid scans: starts them, searches a few points at a time, and finishes them. The report page drives a
// scan while it is open; the cron (or the worker) carries on when it is closed and starts scheduled scans.
import { and, asc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { env } from "@/lib/env";
import { notify } from "@/lib/notify";
import { newMessageId } from "@/lib/mail/compose";
import { sendMail } from "@/lib/mail";
import { owned, type Viewer } from "@/lib/scope";
import { MAP_SPAN } from "../map-check";
import { MapsLimitError, positionOf, rankedNear, searchPlaces, type PlaceDetails } from "../places";
import { credits, spend } from "./credits";
import { mapAlerts } from "../rank/work";
import { nextRun } from "./schedule";
import { findMe, myRanks, rankStats, rankText } from "./stats";
import { FAILED, OK, TODO, type GridConfig, type KeywordData } from "./types";

type Scan = typeof t.gridScans.$inferSelect;
type Result = typeof t.gridResults.$inferSelect;

const WORKERS = 4, PAUSE_MS = 150, TRIES = 3;
/** Google asked us to slow down this many times in a row: give up on the points that are left. */
const MAX_LIMIT_HITS = 12;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class NoCreditsError extends Error {}

export async function startScan(config: GridConfig, userId: string | null, scheduleId: string | null = null): Promise<string> {
  const need = config.points.length * config.keywords.length, c = await credits();
  if (c.left != null) {
    // searches that running scans have promised but not used yet count as gone
    const [w] = await db.select({ n: sql<number>`coalesce(sum(jsonb_array_length(${t.gridScans.config}->'points') - ${t.gridResults.done}), 0)::int` })
      .from(t.gridResults).innerJoin(t.gridScans, eq(t.gridScans.id, t.gridResults.scanId)).where(eq(t.gridScans.status, "running"));
    const left = Math.max(0, c.left - w.n);
    if (need > left) throw new NoCreditsError(`This scan needs ${need} grid credits and ${left} are left. Use fewer points or keywords, or get more grid credits on the Credits page.`);
  }
  return db.transaction(async (tx) => {
    const [scan] = await tx.insert(t.gridScans).values({ config, createdBy: userId, scheduleId }).returning({ id: t.gridScans.id });
    await tx.insert(t.gridResults).values(config.keywords.map((keyword, position) => ({
      scanId: scan.id, position, keyword, data: { biz: [], points: config.points.map(() => ({ s: TODO, list: [], rank: null } as const)) } as KeywordData,
    })));
    return scan.id;
  });
}

export type Progress = { status: "running" | "done"; keywords: { done: number; total: number }[]; /** seconds until Google may be asked again */ wait: number };

async function progress(id: string): Promise<Progress | null> {
  const [scan] = await db.select({ status: t.gridScans.status, waitUntil: t.gridScans.waitUntil, n: sql<number>`jsonb_array_length(${t.gridScans.config}->'points')` })
    .from(t.gridScans).where(eq(t.gridScans.id, id));
  if (!scan) return null;
  const rows = await db.select({ done: t.gridResults.done }).from(t.gridResults).where(eq(t.gridResults.scanId, id)).orderBy(asc(t.gridResults.position));
  return { status: scan.status, keywords: rows.map((r) => ({ done: r.done, total: scan.n })), wait: scan.waitUntil ? Math.max(0, Math.ceil((scan.waitUntil.getTime() - Date.now()) / 1000)) : 0 };
}

/** Stores one point's results; every business is kept once per keyword. */
function record(d: KeywordData, i: number, list: PlaceDetails[], config: GridConfig) {
  const ids = list.map((p) => {
    let k = findMe(d.biz, p);
    if (k < 0) {
      k = d.biz.length;
      // NFKC turns the "bold" letters some listings use into normal ones
      d.biz.push({ name: p.name.normalize("NFKC").slice(0, 160), placeId: p.placeId, cid: p.cid, address: p.address.slice(0, 200), category: p.category.slice(0, 80), rating: p.rating, reviews: p.reviews, lat: p.lat, lng: p.lng, photo: p.photo ?? "" });
    }
    return k;
  });
  d.points[i] = { s: OK, list: ids, rank: positionOf(list, config.business) };
}

/** Searches points of one scan for about `budgetMs`. Safe to call from several places at once: only one works at a time. */
export async function stepScan(id: string, budgetMs: number): Promise<Progress | null> {
  const [scan] = await db.update(t.gridScans).set({ leaseUntil: sql`now() + make_interval(secs => ${Math.ceil(budgetMs / 1000) + 40})` })
    .where(and(eq(t.gridScans.id, id), eq(t.gridScans.status, "running"),
      or(isNull(t.gridScans.leaseUntil), lte(t.gridScans.leaseUntil, sql`now()`)), or(isNull(t.gridScans.waitUntil), lte(t.gridScans.waitUntil, sql`now()`))))
    .returning();
  if (!scan) return progress(id);
  const deadline = Date.now() + budgetMs, { config } = scan;
  const results = await db.select().from(t.gridResults).where(eq(t.gridResults.scanId, id)).orderBy(asc(t.gridResults.position));
  const queue = results.flatMap((r) => r.data.points.flatMap((p, i) => (p.s === TODO ? [{ r, i }] : [])));
  const touched = new Set<Result>();
  let limited = false, used = 0;
  const worker = async () => {
    while (queue.length && !limited && Date.now() < deadline) {
      const { r, i } = queue.shift()!;
      const at = config.points[i];
      touched.add(r);
      try {
        record(r.data, i, await rankedNear(r.keyword, at.lat, at.lng, MAP_SPAN, config.business.country), config);
        used++;
      } catch (e) {
        if (e instanceof MapsLimitError) { limited = true; return; }
        const tries = (r.data.points[i].tries ?? 0) + 1;
        r.data.points[i] = { s: tries >= TRIES ? FAILED : TODO, list: [], rank: null, tries };
      }
      await sleep(PAUSE_MS);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));

  const hits = limited ? (used ? 1 : scan.limitHits + 1) : 0;
  if (hits > MAX_LIMIT_HITS) giveUp(results, touched);
  await save(touched, used, scan);
  const finished = results.every((r) => r.data.points.every((p) => p.s !== TODO));
  // a scan stopped or deleted meanwhile stays stopped
  const [still] = await db.update(t.gridScans).set({
    leaseUntil: null, limitHits: hits, waitUntil: limited && !finished ? new Date(Date.now() + Math.min(10, hits) * 60_000) : null,
    ...(finished ? { status: "done" as const, finishedAt: new Date() } : {}),
  }).where(and(eq(t.gridScans.id, id), eq(t.gridScans.status, "running"))).returning({ id: t.gridScans.id });
  if (finished && still) await announce(scan, results);
  if (!finished && !still) {
    // stopped while this step was searching: the points left are "not measured", as stopScan marked them
    const left = new Set<Result>();
    giveUp(results, left);
    await save(left, 0, scan);
  }
  return progress(id);
}

function giveUp(results: Result[], touched: Set<Result>) {
  for (const r of results) r.data.points.forEach((p, i) => { if (p.s === TODO) { r.data.points[i] = { s: FAILED, list: [], rank: null }; touched.add(r); } });
}

async function save(rows: Iterable<Result>, used: number, scan: Scan) {
  for (const r of rows) {
    const done = r.data.points.filter((p) => p.s !== TODO).length;
    await db.update(t.gridResults).set({ data: r.data, done, avgRank: done === r.data.points.length ? rankStats(myRanks(r.data)).avg : null }).where(eq(t.gridResults.id, r.id));
  }
  await spend(used, { id: scan.id, name: scan.config.business.name, ownerId: scan.createdBy });
}

/** Ends a running scan now: points not searched yet are marked as not measured. */
export async function stopScan(id: string): Promise<void> {
  const [scan] = await db.update(t.gridScans).set({ status: "done", finishedAt: new Date(), leaseUntil: null, waitUntil: null })
    .where(and(eq(t.gridScans.id, id), eq(t.gridScans.status, "running"))).returning();
  if (!scan) return;
  const results = await db.select().from(t.gridResults).where(eq(t.gridResults.scanId, id));
  const touched = new Set<Result>();
  giveUp(results, touched);
  await save(touched, 0, scan);
}

/** A scheduled scan is finished: tell the person who made the schedule. */
async function announce(scan: Scan, results: Result[]) {
  if (!scan.scheduleId || !scan.createdBy) return;
  const name = scan.config.business.name, href = `/gmb/grid-scan/${scan.id}`;
  const lines = results.map((r) => `${r.keyword}: average rank ${rankText(rankStats(myRanks(r.data)).avg)}`);
  await notify([scan.createdBy], { kind: "grid_scan", title: `Grid scan finished: ${name}`, body: lines.join(" · "), href });
  await mapAlerts(scan, results).catch((e) => console.error("[grid] map alerts", e));
  try {
    const [sch] = await db.select({ emailMe: t.gridSchedules.emailMe }).from(t.gridSchedules).where(eq(t.gridSchedules.id, scan.scheduleId));
    if (!sch?.emailMe) return;
    const [user] = await db.select({ email: t.users.email }).from(t.users).where(and(eq(t.users.id, scan.createdBy), eq(t.users.active, true)));
    const mb = await ownMailbox(scan.createdBy);
    if (!user || !mb) return;
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), url = env.appUrl + href;
    await sendMail(mb, {
      from: { name: mb.fromName || "PitchGix", email: mb.email }, to: { email: user.email }, subject: `Grid scan finished: ${name}`.replace(/[\r\n]+/g, " "),
      text: `${lines.join("\n")}\n\nOpen the report: ${url}`,
      html: `<p>The scheduled grid scan for <b>${esc(name)}</b> is finished.</p><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p><a href="${esc(url)}">Open the report</a></p>`,
      messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {},
    });
  } catch (e) { console.error("[grid] could not email the result", e); }
}

/** The person's own connected mailbox, used to email them when a scheduled scan is finished. */
export async function ownMailbox(userId: string) {
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.ownerId, userId), eq(t.mailboxes.status, "active"))).orderBy(asc(t.mailboxes.createdAt)).limit(1);
  return mb ?? null;
}

async function startDue() {
  const due = await db.select().from(t.gridSchedules).where(and(eq(t.gridSchedules.active, true), lte(t.gridSchedules.nextRunAt, new Date()))).limit(20);
  for (const s of due) {
    // whoever moves the next run forward starts this one, so two crons never start it twice
    const [mine] = await db.update(t.gridSchedules).set({ nextRunAt: nextRun(s.rule, new Date(), s.nextRunAt), lastRunAt: new Date(), lastError: "" })
      .where(and(eq(t.gridSchedules.id, s.id), lte(t.gridSchedules.nextRunAt, new Date()), eq(t.gridSchedules.active, true))).returning({ id: t.gridSchedules.id });
    if (!mine) continue;
    try { await startScan(s.config, s.createdBy, s.id); }
    catch (e) {
      const error = e instanceof NoCreditsError ? e.message : "The scan could not be started.";
      if (!(e instanceof NoCreditsError)) console.error("[grid] schedule", s.id, e);
      await db.update(t.gridSchedules).set({ lastError: error }).where(eq(t.gridSchedules.id, s.id));
      await notify([s.createdBy], { kind: "grid_scan", title: `Scheduled grid scan did not run: ${s.config.business.name}`, body: error, href: "/gmb/grid-scan?tab=scheduled" });
    }
  }
}

/** Called by the cron and the worker: starts what is due, then works on unfinished scans until `deadline`. */
export async function gridTick(deadline: number): Promise<void> {
  await startDue();
  while (deadline - Date.now() > 3000) {
    const [next] = await db.select({ id: t.gridScans.id }).from(t.gridScans)
      .where(and(eq(t.gridScans.status, "running"), or(isNull(t.gridScans.leaseUntil), lte(t.gridScans.leaseUntil, new Date())), or(isNull(t.gridScans.waitUntil), lte(t.gridScans.waitUntil, new Date()))))
      .orderBy(asc(t.gridScans.createdAt)).limit(1);
    if (!next) return;
    await stepScan(next.id, Math.min(10_000, deadline - Date.now()));
  }
}

/**
 * The scan and its keyword results. With a viewer: only the viewer's own scan (an admin sees every one).
 * `null` only for code without a signed-in user that has already checked access (share token, signed print link).
 */
export async function loadScan(id: string, viewer: Viewer | null) {
  const [scan] = await db.select().from(t.gridScans).where(and(eq(t.gridScans.id, id), viewer ? owned(viewer, t.gridScans.createdBy) : undefined));
  if (!scan) return null;
  const results = await db.select().from(t.gridResults).where(eq(t.gridResults.scanId, id)).orderBy(asc(t.gridResults.position));
  return { scan, results };
}
export type LoadedScan = NonNullable<Awaited<ReturnType<typeof loadScan>>>;

/** The profile picture of the scanned business, from the scan itself; undefined = this scan never read it. */
export function photoOf({ scan, results }: LoadedScan): string | undefined {
  const b = scan.config.business;
  if (b.photo) return b.photo;
  for (const r of results) { const p = r.data.biz[findMe(r.data.biz, b)]?.photo; if (p !== undefined) return p; }
  return b.photo;
}

/** Scans made before pictures were read: looks the picture up once and keeps it with the scan. */
export async function fillPhoto(row: LoadedScan): Promise<void> {
  const b = row.scan.config.business;
  if (photoOf(row) !== undefined) return;
  try {
    const found = await searchPlaces(`${b.name} ${b.address}`);
    const photo = found[findMe(found, b)]?.photo ?? "";
    b.photo = photo;
    await db.update(t.gridScans).set({ config: sql`jsonb_set(${t.gridScans.config}, '{business,photo}', ${JSON.stringify(photo)}::jsonb)` }).where(eq(t.gridScans.id, row.scan.id));
  } catch { /* Google did not answer: the next visit tries again */ }
}

/**
 * Finished scans of the same business with at least one of these keywords, newest first (for "compare" and the history).
 * Only scans of the same owner: another user's scans of that business stay private, also in a shared client report.
 */
export async function earlierScans(scan: Scan) {
  const b = scan.config.business, cfg = t.gridScans.config;
  const same = b.placeId ? sql`${cfg}->'business'->>'placeId' = ${b.placeId}` : b.cid ? sql`${cfg}->'business'->>'cid' = ${b.cid}` : sql`lower(${cfg}->'business'->>'name') = lower(${b.name})`;
  const sameOwner = scan.createdBy ? eq(t.gridScans.createdBy, scan.createdBy) : isNull(t.gridScans.createdBy);
  const scans = await db.select().from(t.gridScans)
    .where(and(same, sameOwner, eq(t.gridScans.status, "done"), sql`${t.gridScans.createdAt} < ${scan.createdAt.toISOString()}::timestamptz`)).orderBy(sql`${t.gridScans.createdAt} desc`).limit(12);
  if (!scans.length) return [];
  const rows = await db.select().from(t.gridResults).where(and(inArray(t.gridResults.scanId, scans.map((s) => s.id)), inArray(t.gridResults.keyword, scan.config.keywords)));
  return scans.map((s) => ({ scan: s, results: rows.filter((r) => r.scanId === s.id) })).filter((s) => s.results.length);
}
