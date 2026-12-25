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
import { headline, rankMail, slackText, weeklyMail, weeklySlack, type Told, type Week } from "./mail";
import { addDays, average, countUp, countryName, lineOf, mapEvents, moved, replay, siteName, type Day } from "./rules";
import { keywordDays, latestDay } from "./search-console";

const T = t.rankTrackers, K = t.rankKeywords, D = t.rankDays, A = t.rankAlerts;
export type Tracker = typeof T.$inferSelect;

/** Google keeps 16 months. */
const HISTORY = 486;
/** Days replayed for alerts: far more than any rule looks back. */
const LOOK_BACK = 120;
const EVERY_H = 8, KEEP_ALERTS = 365;
const DAY_MS = 86_400_000;

export const trackerName = (x: Pick<Tracker, "name" | "property" | "country" | "device">) =>
  [x.name || siteName(x.property), x.country && countryName(x.country), x.device && x.device.toLowerCase()].filter(Boolean).join(" · ");

/** The coming Monday, 3:30 in the morning UTC: 9:00 in India. */
export function nextMonday(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 3, 30));
  do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() !== 1);
  return d;
}

async function saveDays(ids: Map<string, string>, got: Map<string, Day[]>) {
  const rows = [...got].flatMap(([k, days]) => days.map((d) => ({ keywordId: ids.get(k)!, ...d })));
  for (let i = 0; i < rows.length; i += 1000) {
    await db.insert(D).values(rows.slice(i, i + 1000)).onConflictDoUpdate({
      target: [D.keywordId, D.day],
      set: { position: sql`excluded.position`, clicks: sql`excluded.clicks`, impressions: sql`excluded.impressions`, pages: sql`excluded.pages` },
    });
  }
}

/** Works out every keyword's row of the table once, after a read. */
export async function saveLines(trackerId: string, latest: string): Promise<void> {
  const ids = (await db.select({ id: K.id }).from(K).where(and(eq(K.trackerId, trackerId), isNotNull(K.handledDay)))).map((k) => k.id);
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200), days = Map.groupBy(await db.select().from(D).where(and(inArray(D.keywordId, part), sql`${D.day} > ${addDays(latest, -62)}`)), (d) => d.keywordId);
    const lines = part.map((id) => ({ id, line: lineOf(days.get(id) ?? [], latest) }));
    await db.execute(sql`UPDATE rank_keywords k SET line = x.line FROM jsonb_to_recordset(${JSON.stringify(lines)}::jsonb) AS x(id uuid, line jsonb) WHERE k.id = x.id`);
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

/** Reads what is new for one website. The caller has claimed it. False: more history is left for the next run. Exported for the tests. */
export async function checkTracker(tr: Tracker, now = new Date(), until = Date.now() + 35_000): Promise<boolean> {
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
  // 16 months of a few keywords at a time; a long list goes on in the next run, so that one check stays short
  let i = 0;
  for (; i < fresh.length && (!i || Date.now() < until); i += 25) {
    const part = fresh.slice(i, i + 25);
    await read(part, addDays(today, -HISTORY));
    // their past is history, not news: alerts start with the next day Google publishes
    await db.update(K).set({ handledDay: latest }).where(inArray(K.id, part.map((k) => k.id)));
  }
  await findChanges(tr, known, latest);
  if (fresh.length || latest !== tr.latestDay || known.some((k) => !k.line)) await saveLines(tr.id, latest);
  const done = i >= fresh.length;
  await db.update(T).set({ latestDay: latest, checkedAt: now, error: "", nextAt: done ? new Date(now.getTime() + EVERY_H * 3_600_000) : now }).where(eq(T.id, tr.id));
  return done;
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

/** Sends unless the user has switched every rank email off. */
async function email(userId: string, m: { subject: string; html: string; text: string }): Promise<string> {
  const [off] = await db.select({ id: t.rankPrefs.userId }).from(t.rankPrefs).where(and(eq(t.rankPrefs.userId, userId), eq(t.rankPrefs.email, false)));
  if (off) return "";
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

const C = t.rankSlack, MOST_FAILS = 5;
type Channel = typeof C.$inferSelect;
/** Sends to every channel of the user that wants it. `text` gives "" when a channel has nothing to get. */
async function slackAll(userId: string, wants: (c: Channel) => boolean, text: (c: Channel) => string): Promise<string[]> {
  const problems: string[] = [];
  for (const c of await db.select().from(C).where(and(eq(C.ownerId, userId), eq(C.paused, false)))) {
    const m = wants(c) ? text(c) : "";
    if (!m) continue;
    const error = await slack(decrypt(c.hookEnc), m), fails = error ? c.fails + 1 : 0, paused = fails >= MOST_FAILS;
    if (error || c.fails) await db.update(C).set({ error, fails, paused }).where(eq(C.id, c.id));
    if (error) problems.push(`${c.name}: ${error}`);
    if (paused) await notify([userId], { kind: "rank", title: `Slack channel paused: ${c.name}`, body: `${MOST_FAILS} messages in a row did not arrive. ${error}`, href: "/gmb/rank-alerts?tab=send" });
  }
  return problems;
}
const gets = (c: Channel, trackerId: string) => !c.trackers || c.trackers.includes(trackerId);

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
    ...await slackAll(tr.ownerId, (x) => gets(x, id), (x) => { const mine = list.filter((a) => (x.rules as string[]).includes(a.rule)); return mine.length ? slackText(name, mine, url) : ""; }),
  ].filter(Boolean);
  await db.update(T).set({ sendError: problems.join(" ") }).where(eq(T.id, id));
}

/** The week in a few numbers, from what is saved: nothing is asked of Google. Null: no positions yet. */
export async function weekOf(tr: Tracker): Promise<Week | null> {
  const rows = (await db.select({ keyword: K.keyword, line: K.line }).from(K).where(eq(K.trackerId, tr.id))).flatMap((k) => (k.line ? [{ keyword: k.keyword, ...k.line }] : []));
  if (!tr.latestDay || !rows.some((r) => r.position != null)) return null;
  const by = (sign: number) => rows.filter((r) => r.d7 && !r.d7.thin && r.d7.by * sign > 0).sort((a, b) => sign * (b.d7!.by - a.d7!.by) || b.impressions - a.impressions).slice(0, 5).map((r) => ({ keyword: r.keyword, by: r.d7!.by, position: r.position }));
  const at = rows.map((r) => r.position), was = rows.map((r) => r.before);
  return { latest: tr.latestDay, keywords: rows.length, now: countUp(at), before: countUp(was), average: average(at), averageBefore: average(was), moved: moved(rows), up: by(1), down: by(-1) };
}

/** Mondays: one summary for each website that wants one. Exported for the tests. */
export async function weeklyTick(deadline: number): Promise<void> {
  const due = await db.select({ id: T.id }).from(T).where(lte(T.weeklyAt, sql`now()`)).orderBy(asc(T.weeklyAt)).limit(100);
  for (const x of due) {
    if (Date.now() > deadline - 10_000) return;
    // claimed by moving the date, so two runs never send the same summary
    const [tr] = await db.update(T).set({ weeklyAt: nextMonday() }).where(and(eq(T.id, x.id), lte(T.weeklyAt, sql`now()`))).returning();
    const w = tr && (await weekOf(tr));
    if (!w) continue;
    const name = trackerName(tr), href = `/gmb/rank-alerts/${tr.id}`, m = weeklyMail(name, w, env.appUrl + href);
    if (tr.channels.inApp) await notify([tr.ownerId], { kind: "rank", title: m.subject, body: `${w.moved.up} up, ${w.moved.down} down, ${w.now.top10} in the top 10`, href });
    const problems = [tr.channels.email ? await email(tr.ownerId, m) : "", ...await slackAll(tr.ownerId, (c) => c.weekly && gets(c, tr.id), () => weeklySlack(name, w, env.appUrl + href))].filter(Boolean);
    await db.update(T).set({ sendError: problems.join(" ") }).where(eq(T.id, tr.id));
  }
}

/** Called by the cron and the worker. */
export async function rankTick(deadline: number): Promise<void> {
  const due = await db.select({ id: T.id }).from(T).where(lte(T.nextAt, sql`now()`)).orderBy(asc(T.nextAt)).limit(100);
  for (const x of due) {
    if (Date.now() > deadline - 12_000) return;
    await runTracker(x.id).catch((e) => console.error("[rank] tick", x.id, e));
  }
  await weeklyTick(deadline).catch((e) => console.error("[rank] weekly", e));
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
  await slackAll(scan.createdBy, (c) => c.maps, () => slackText(name, list, env.appUrl + href, "Open the scan"));
  if (rules.email) {
    const problem = await email(scan.createdBy, rankMail(name, list, env.appUrl + href, "A scheduled map scan found this. Change it under Rank alerts in PitchGix."));
    if (problem) await notify([scan.createdBy], { kind: "rank", title: `Map alert email not sent: ${name}`, body: problem, href: "/gmb/rank-alerts?tab=maps" });
  }
}
