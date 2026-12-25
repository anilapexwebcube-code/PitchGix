import "server-only";
// Rank alerts at work: reads each website's keywords from Search Console three times a day, turns changes that held
// into alerts, and sends at most one message a day per website. Run by the cron, the worker, and the page right
// after a website is added. Map scans add their own alerts when a scheduled scan finishes (mapAlerts).
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { decrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { notify } from "@/lib/notify";
import { loadLink } from "@/lib/site-audit/google";
import { myRanks, rankStats } from "../grid/stats";
import type { KeywordData } from "../grid/types";
import { headline, rankMail, slackText, type Told } from "./mail";
import { addDays, countryName, mapEvents, replay, siteName, type Day } from "./rules";
import { keywordDays, latestDay } from "./search-console";

const T = t.rankTrackers, K = t.rankKeywords, D = t.rankDays, A = t.rankAlerts;
export type Tracker = typeof T.$inferSelect;

/** Google keeps 16 months. */
const HISTORY = 486;
/** Days replayed for alerts: far more than any rule looks back. */
const LOOK_BACK = 120;
const EVERY_H = 8, KEEP_ALERTS = 365;
const DAY_MS = 86_400_000;

export const trackerName = (x: Pick<Tracker, "property" | "country" | "device">) =>
  [siteName(x.property), x.country && countryName(x.country), x.device && x.device.toLowerCase()].filter(Boolean).join(" · ");

async function saveDays(ids: Map<string, string>, got: Map<string, Day[]>) {
  const rows = [...got].flatMap(([k, days]) => days.map((d) => ({ keywordId: ids.get(k)!, ...d })));
  for (let i = 0; i < rows.length; i += 1000) {
    await db.insert(D).values(rows.slice(i, i + 1000)).onConflictDoUpdate({
      target: [D.keywordId, D.day],
      set: { position: sql`excluded.position`, clicks: sql`excluded.clicks`, impressions: sql`excluded.impressions`, pages: sql`excluded.pages` },
    });
  }
}

/** New events of these keywords, from what is saved. */
async function findChanges(tr: Tracker, keywords: (typeof K.$inferSelect)[], latest: string) {
  const old = keywords.filter((k) => k.handledDay && k.handledDay < latest);
  if (!old.length) return;
  const ids = old.map((k) => k.id), from = addDays(latest, -LOOK_BACK);
  const [days, before] = await Promise.all([
    db.select().from(D).where(and(inArray(D.keywordId, ids), sql`${D.day} >= ${from}`)),
    db.selectDistinct({ id: D.keywordId }).from(D).where(and(inArray(D.keywordId, ids), lt(D.day, from))),
  ]);
  const seen = new Set(before.map((b) => b.id)), by = Map.groupBy(days, (d) => d.keywordId);
  const found = old.flatMap((k) => replay(by.get(k.id) ?? [], { latest, target: k.targetUrl, threshold: tr.threshold, rules: tr.rules, seenBefore: seen.has(k.id) })
    .filter((e) => e.day > k.handledDay!).map((e) => ({ ownerId: tr.ownerId, trackerId: tr.id, keywordId: k.id, about: trackerName(tr), keyword: k.keyword, ...e })));
  // the alerts and the day they are handled up to belong together: a crash in between must not lose or double them
  await db.transaction(async (tx) => {
    if (found.length) await tx.insert(A).values(found).onConflictDoNothing();
    await tx.update(K).set({ handledDay: latest }).where(and(inArray(K.id, ids), lt(K.handledDay, latest)));
  });
}

/** Reads what is new for one website. The caller has claimed it. Exported for the tests. */
export async function checkTracker(tr: Tracker, now = new Date()): Promise<void> {
  const today = now.toISOString().slice(0, 10);
  const link = tr.linkId ? await loadLink(tr.linkId, tr.ownerId) : null;
  if (!link) throw new Error("Its Google account is not connected any more. Connect Search Console again.");
  const latest = await latestDay(link, tr.property, today);
  const keywords = await db.select().from(K).where(eq(K.trackerId, tr.id)).orderBy(asc(K.createdAt));
  const fresh = keywords.filter((k) => !k.handledDay), known = keywords.filter((k) => k.handledDay);
  const read = async (list: typeof keywords, from: string) => {
    if (list.length && from <= latest) await saveDays(new Map(list.map((k) => [k.keyword, k.id])), await keywordDays(link, tr.property, list.map((k) => k.keyword), from, latest, tr));
  };
  if (known.length && (!tr.latestDay || latest > tr.latestDay)) await read(known, addDays(tr.latestDay ?? latest, -3));
  // 16 months of a few keywords at a time, so that one check stays short
  for (let i = 0; i < fresh.length; i += 25) {
    const part = fresh.slice(i, i + 25);
    await read(part, addDays(today, -HISTORY));
    // their past is history, not news: alerts start with the next day Google publishes
    await db.update(K).set({ handledDay: latest }).where(inArray(K.id, part.map((k) => k.id)));
  }
  await findChanges(tr, known, latest);
  await db.update(T).set({ latestDay: latest, checkedAt: now, error: "", nextAt: new Date(now.getTime() + EVERY_H * 3_600_000) }).where(eq(T.id, tr.id));
}

/** Claims the website first, so the cron, the worker and the page never read it at the same time. */
export async function runTracker(id: string, force = false): Promise<void> {
  const [tr] = await db.update(T).set({ nextAt: sql`now() + interval '5 minutes'` })
    .where(and(eq(T.id, id), force ? undefined : lte(T.nextAt, sql`now()`))).returning();
  if (!tr) return;
  try {
    await checkTracker(tr);
  } catch (e) {
    const known = e instanceof Error && !("severity" in e) && !/^failed query/i.test(e.message);
    if (!known) console.error("[rank] tracker", id, e);
    const error = known ? (e as Error).message.slice(0, 400) : "The rankings could not be read. PitchGix tries again by itself.";
    await db.update(T).set({ error, nextAt: new Date(Date.now() + 2 * 3_600_000) }).where(eq(T.id, id));
    // told once, when it starts
    if (!tr.error && tr.latestDay) await notify([tr.ownerId], { kind: "rank", title: `Rank alerts could not read ${siteName(tr.property)}`, body: error, href: `/gmb/rank-alerts/${id}` });
    return;
  }
  await tell(id).catch((e) => console.error("[rank] tell", id, e));
}

/** The person's own mailbox sends the email, as for scheduled scans and audits. */
export async function mailTo(userId: string) {
  const [user] = await db.select({ email: t.users.email }).from(t.users).where(and(eq(t.users.id, userId), eq(t.users.active, true)));
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.ownerId, userId), eq(t.mailboxes.status, "active"))).orderBy(asc(t.mailboxes.createdAt)).limit(1);
  return user && mb ? { to: user.email, mb } : null;
}
const NO_MAILBOX = "The email was not sent: connect a mailbox under Mailboxes first. PitchGix sends from your own address.";

async function email(userId: string, m: { subject: string; html: string; text: string }): Promise<string> {
  const via = await mailTo(userId);
  if (!via) return NO_MAILBOX;
  try {
    await sendMail(via.mb, { from: { name: via.mb.fromName || "PitchGix", email: via.mb.email }, to: { email: via.to }, ...m, messageId: newMessageId(crypto.randomUUID(), via.mb.email), headers: {} });
    return "";
  } catch (e) {
    console.error("[rank] email", e);
    return `The email was not sent: ${(e as Error).message.slice(0, 200)}`;
  }
}

export async function slack(hook: string, text: string): Promise<string> {
  try {
    const r = await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), redirect: "error", signal: AbortSignal.timeout(10_000) });
    return r.ok ? "" : `Slack did not take the message (${r.status}). The webhook may have been removed: add a new one.`;
  } catch { return "Slack could not be reached."; }
}

/** Sends what is waiting, once a day at most. Exported for the tests. */
export async function tell(id: string): Promise<void> {
  const waiting = db.select({ n: sql`1` }).from(A).where(and(eq(A.trackerId, id), isNull(A.sentAt)));
  // claimed by moving told_at, so two runs never send the same list
  const [tr] = await db.update(T).set({ toldAt: sql`now()` })
    .where(and(eq(T.id, id), or(isNull(T.toldAt), lt(T.toldAt, sql`now() - interval '23 hours'`)), sql`exists ${waiting}`)).returning();
  if (!tr) return;
  const list = await db.update(A).set({ sentAt: sql`now()` }).where(and(eq(A.trackerId, id), isNull(A.sentAt))).returning();
  if (!list.length) return;
  list.sort((a, b) => Number(a.up ?? true) - Number(b.up ?? true) || a.keyword.localeCompare(b.keyword));
  const name = trackerName(tr), href = `/gmb/rank-alerts/${id}?tab=alerts`, url = env.appUrl + href, c = tr.channels;
  if (c.inApp) await notify([tr.ownerId], { kind: "rank", title: headline(name, list), body: list.slice(0, 4).map((a) => `${a.keyword}: ${a.text}`).join(" · "), href });
  const problems = [
    c.email ? await email(tr.ownerId, rankMail(name, list, url, "You get at most one email a day for each website. Change it under Rank alerts in PitchGix.")) : "",
    c.slack && tr.slackEnc ? await slack(decrypt(tr.slackEnc), slackText(name, list, url)) : "",
  ].filter(Boolean);
  await db.update(T).set({ sendError: problems.join(" ") }).where(eq(T.id, id));
}

/** Called by the cron and the worker. */
export async function rankTick(deadline: number): Promise<void> {
  const due = await db.select({ id: T.id }).from(T).where(lte(T.nextAt, sql`now()`)).orderBy(asc(T.nextAt)).limit(100);
  for (const x of due) {
    if (Date.now() > deadline - 12_000) return;
    await runTracker(x.id).catch((e) => console.error("[rank] tick", x.id, e));
  }
  if (due.length) await db.delete(A).where(lt(A.createdAt, new Date(Date.now() - KEEP_ALERTS * DAY_MS)));
}

// ---------- map scans ----------

type Scan = typeof t.gridScans.$inferSelect;
const stats = (d: KeywordData) => rankStats(myRanks(d));

/**
 * A scheduled scan is finished: compares each keyword with the scan before it over exactly the same points, and
 * tells the owner at once. Scans with other points, and scans with many points not measured, are never compared.
 */
export async function mapAlerts(scan: Scan, results: { keyword: string; data: KeywordData }[]): Promise<void> {
  if (!scan.scheduleId || !scan.createdBy) return;
  const [row] = await db.select().from(t.rankMapRules).where(eq(t.rankMapRules.scheduleId, scan.scheduleId));
  if (!row) return;
  const rules = row.rules, n = scan.config.points.length, S = t.gridScans, R = t.gridResults, b = scan.config.business;
  const same = b.placeId ? sql`${S.config}->'business'->>'placeId' = ${b.placeId}` : b.cid ? sql`${S.config}->'business'->>'cid' = ${b.cid}` : sql`${S.config}->'business'->>'name' = ${b.name}`;
  const name = b.name, day = new Date().toISOString().slice(0, 10), found: (typeof A.$inferInsert)[] = [];
  for (const r of results) {
    const now = stats(r.data);
    if (now.measured < n * 0.8) continue;
    const [before] = await db.select({ data: R.data }).from(R).innerJoin(S, eq(S.id, R.scanId))
      .where(and(eq(R.keyword, r.keyword), ne(S.id, scan.id), eq(S.createdBy, scan.createdBy), eq(S.status, "done"), isNotNull(R.avgRank), lt(S.createdAt, scan.createdAt), same,
        sql`${S.config}->'points' = ${JSON.stringify(scan.config.points)}::jsonb`)).orderBy(desc(S.createdAt)).limit(1);
    const was = before && stats(before.data);
    if (!was || was.measured < n * 0.8) continue;
    for (const e of mapEvents(was, now, rules)) found.push({ ownerId: scan.createdBy, scheduleId: scan.scheduleId, scanId: scan.id, about: name, keyword: r.keyword, day, sentAt: new Date(), ...e });
  }
  if (!found.length) return;
  const list: Told[] = await db.insert(A).values(found).onConflictDoNothing().returning();
  if (!list.length) return;
  const href = `/gmb/grid-scan/${scan.id}`;
  if (rules.inApp) await notify([scan.createdBy], { kind: "rank", title: headline(name, list), body: list.map((a) => `${a.keyword}: ${a.text}`).join(" · "), href });
  if (rules.email) {
    const problem = await email(scan.createdBy, rankMail(name, list, env.appUrl + href, "A scheduled map scan found this. Change it under Rank alerts in PitchGix."));
    if (problem) await notify([scan.createdBy], { kind: "rank", title: `Map alert email not sent: ${name}`, body: problem, href: "/gmb/rank-alerts?tab=maps" });
  }
}
