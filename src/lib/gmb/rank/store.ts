import "server-only";
// Rank alerts: reading and changing websites, keywords, rules and alerts. Every function checks whose row it is.
import { and, count, desc, eq, gte, inArray, isNull, isNotNull, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { encrypt } from "@/lib/crypto";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import { listGscSites, loadLink } from "@/lib/site-audit/google";
import {
  ALL_RULES, COUNTRIES, DEVICES, GROUPS, MAP_RULES, MOST_AT_START, MOST_KEYWORDS, MOVES, NO_MAP_RULES, RULES, addDays, bandDays, cleanKeywords, lineOf, place,
  siteName, type BandDay, type Channels, type Day, type Device, type Line, type MapRules, type RuleSet,
} from "./rules";
import { topSearches, type Suggestion } from "./search-console";
import { isSlackHook } from "./mail";
import type { Tracker } from "./work";

const T = t.rankTrackers, K = t.rankKeywords, D = t.rankDays, A = t.rankAlerts, S = t.gridSchedules;
const MOST_TRACKERS = 50, YEAR = 365 * 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);

// ---------- websites ----------

export type Property = { link: string; email: string; site: string };
/** The user's Google accounts that can read Search Console, and the websites in them. */
export async function listProperties(userId: string): Promise<{ accounts: { id: string; email: string; error: string }[]; properties: Property[] }> {
  const links = await db.select().from(t.googleLinks).where(eq(t.googleLinks.ownerId, userId)).orderBy(t.googleLinks.createdAt);
  const read = await Promise.all(links.filter((l) => l.scopes.includes("webmasters")).map(async (l) => {
    try { return { id: l.id, email: l.email, error: "", sites: await listGscSites(l, "") }; } catch (e) { return { id: l.id, email: l.email, error: (e as Error).message.slice(0, 400), sites: [] as string[] }; }
  }));
  const seen = new Set<string>();
  return {
    accounts: read.map(({ id, email, error }) => ({ id, email, error })),
    properties: read.flatMap((a) => a.sites.map((site) => ({ link: a.id, email: a.email, site }))).filter((p) => !seen.has(p.site) && !!seen.add(p.site)).sort((a, b) => siteName(a.site).localeCompare(siteName(b.site))),
  };
}

export async function hasSearchConsole(userId: string): Promise<boolean> {
  const links = await db.select({ scopes: t.googleLinks.scopes }).from(t.googleLinks).where(eq(t.googleLinks.ownerId, userId));
  return links.some((l) => l.scopes.includes("webmasters"));
}

const okCountry = (c: string) => COUNTRIES.some(([x]) => x === c), okDevice = (d: string): d is Device => DEVICES.some(([x]) => x === d);

export async function suggest(userId: string, linkId: string, site: string, country: string, device: string): Promise<Suggestion[]> {
  const link = isUuid(linkId) ? await loadLink(linkId, userId) : null;
  if (!link) throw new Error("That Google account is not connected any more. Connect it again.");
  return topSearches(link, site, { country: okCountry(country) ? country : "", device: okDevice(device) ? device : "" }, today(), 25);
}

export type NewTracker = { link: string; site: string; country: string; device: string; keywords: string[]; threshold: number; email: boolean; inApp: boolean };
export async function addTracker(userId: string, x: NewTracker): Promise<{ id: string; keywords: number }> {
  const keywords = cleanKeywords(x.keywords.map(String));
  if (!keywords.length) throw new Error("Pick at least one keyword.");
  if (keywords.length > MOST_AT_START) throw new Error(`Pick up to ${MOST_AT_START} keywords. You can add more later.`);
  if (!okCountry(x.country) || !okDevice(x.device)) throw new Error("Pick a country and a device from the list.");
  if (!x.email && !x.inApp) throw new Error("Pick where the alerts go: email, the app, or both.");
  const link = isUuid(x.link) ? await loadLink(x.link, userId) : null;
  if (!link) throw new Error("That Google account is not connected any more. Connect it again.");
  if (!(await listGscSites(link, "")).includes(x.site)) throw new Error("That website is not in this Search Console account.");
  const [n] = await db.select({ n: count() }).from(T).where(eq(T.ownerId, userId));
  if (n.n >= MOST_TRACKERS) throw new Error(`You can follow up to ${MOST_TRACKERS} websites. Delete one first.`);
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(T).values({
      ownerId: userId, linkId: link.id, property: x.site, country: x.country, device: x.device as Device, rules: ALL_RULES,
      threshold: (MOVES as readonly number[]).includes(x.threshold) ? x.threshold : 5, channels: { email: !!x.email, inApp: !!x.inApp, slack: false },
    }).onConflictDoNothing().returning({ id: T.id });
    if (!row) throw new Error(`You already follow ${siteName(x.site)} for this country and device. Open it to add keywords.`);
    await tx.insert(K).values(keywords.map((keyword) => ({ trackerId: row.id, keyword })));
    return { id: row.id, keywords: keywords.length };
  });
}

export async function loadTracker(v: Viewer, id: string): Promise<Tracker | null> {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(T).where(and(eq(T.id, id), owned(v, T.ownerId)));
  return row ?? null;
}
export async function mustLoad(v: Viewer, id: string): Promise<Tracker> {
  const tr = await loadTracker(v, id);
  if (!tr) throw new Error("That website is not in your list.");
  return tr;
}

export async function addKeywords(tr: Tracker, raw: string[]): Promise<number> {
  const wanted = cleanKeywords(raw.map(String));
  if (!wanted.length) throw new Error("Type at least one keyword.");
  const have = new Set((await db.select({ k: K.keyword }).from(K).where(eq(K.trackerId, tr.id))).map((x) => x.k));
  const add = wanted.filter((k) => !have.has(k));
  if (!add.length) throw new Error("These keywords are already on the list.");
  if (have.size + add.length > MOST_KEYWORDS) throw new Error(`A website can have up to ${MOST_KEYWORDS} keywords. ${Math.max(0, MOST_KEYWORDS - have.size)} more fit.`);
  await db.insert(K).values(add.map((keyword) => ({ trackerId: tr.id, keyword }))).onConflictDoNothing();
  return add.length;
}

export async function setTarget(tr: Tracker, keywordId: string, raw: string): Promise<void> {
  let url = raw.trim();
  if (url) {
    if (url.startsWith("/") && !tr.property.startsWith("sc-domain:")) url = new URL(url, tr.property).toString();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    let host = "";
    try { host = new URL(url).hostname.toLowerCase(); } catch { throw new Error("Type a full page address, such as https://example.com/page."); }
    const site = siteName(tr.property).split("/")[0].toLowerCase();
    if (host.replace(/^www\./, "") !== site && !host.endsWith(`.${site}`)) throw new Error(`The page has to be on ${site}.`);
    if (url.length > 1000) throw new Error("That address is too long.");
  }
  const done = await db.update(K).set({ targetUrl: url }).where(and(eq(K.id, keywordId), eq(K.trackerId, tr.id))).returning({ id: K.id });
  if (!done.length) throw new Error("That keyword is not on the list any more.");
}

export type RulesInput = { rules: RuleSet; threshold: number; channels: Channels; /** a new webhook; "" = keep the saved one */ hook: string };
export async function saveRules(tr: Tracker, x: RulesInput): Promise<void> {
  const rules = Object.fromEntries(RULES.map((r) => [r.id, x.rules?.[r.id] === true])) as RuleSet;
  const channels: Channels = { inApp: x.channels?.inApp === true, email: x.channels?.email === true, slack: x.channels?.slack === true };
  if (!(MOVES as readonly number[]).includes(x.threshold)) throw new Error("Pick a number of places from the list.");
  const hook = String(x.hook ?? "").trim();
  if (hook && !isSlackHook(hook)) throw new Error("That is not a Slack webhook. It starts with https://hooks.slack.com/services/.");
  if (channels.slack && !hook && !tr.slackEnc) throw new Error("Paste the Slack webhook address first, or switch Slack off.");
  await db.update(T).set({ rules, channels, threshold: x.threshold, ...(hook ? { slackEnc: encrypt(hook) } : {}), sendError: "" }).where(eq(T.id, tr.id));
}

// ---------- what the pages show ----------

async function daysOf(trackerIds: string[], from?: string): Promise<Map<string, Day[]>> {
  if (!trackerIds.length) return new Map();
  const rows = await db.select({ id: D.keywordId, day: D.day, position: D.position, clicks: D.clicks, impressions: D.impressions, pages: D.pages })
    .from(D).innerJoin(K, eq(K.id, D.keywordId)).where(and(inArray(K.trackerId, trackerIds), from ? gte(D.day, from) : undefined));
  return Map.groupBy(rows, (r) => r.id);
}

const newest = (day: string | null, keywords: { handledDay: string | null }[]) => keywords.reduce<string | null>((a, k) => (k.handledDay && (!a || k.handledDay > a) ? k.handledDay : a), day);

export type Counts = { top3: number; top10: number; top20: number; top100: number };
const countUp = (positions: (number | null | undefined)[]): Counts => {
  const p = positions.filter((x): x is number => x != null).map(place), n = (to: number) => p.filter((x) => x <= to).length;
  return { top3: n(3), top10: n(10), top20: n(20), top100: n(100) };
};

export type KeywordRow = Line & { id: string; keyword: string; target: string; reading: boolean };
export type TrackerView = { rows: KeywordRow[]; now: Counts; before: Counts; bands: BandDay[]; latest: string | null };
export async function trackerView(tr: Tracker): Promise<TrackerView> {
  const [keywords, days] = await Promise.all([db.select().from(K).where(eq(K.trackerId, tr.id)).orderBy(K.createdAt, K.keyword), daysOf([tr.id], addDays(tr.latestDay ?? today(), -100))]);
  // a read that finishes while the page loads: its keywords already know a newer day than the website's own row
  const latest = newest(tr.latestDay, keywords);
  const end = latest ?? today(), of = (id: string) => days.get(id) ?? [];
  const rows = keywords.map((k) => ({ id: k.id, keyword: k.keyword, target: k.targetUrl, reading: !k.handledDay, ...lineOf(of(k.id), end) }));
  const week = addDays(end, -7);
  return {
    rows, latest, now: countUp(rows.map((r) => r.position)), before: countUp(keywords.map((k) => lineOf(of(k.id), week).position)),
    bands: latest ? bandDays(keywords.map((k) => of(k.id)), end, 90) : [],
  };
}

export type TrackerCard = {
  id: string; owner: string; property: string; country: string; device: Device; latest: string | null; error: string; reading: boolean;
  keywords: number; now: Counts; up: number; down: number; average: number | null; groups: number[]; unread: number;
};
export async function listTrackers(v: Viewer): Promise<TrackerCard[]> {
  const all = await db.select().from(T).where(owned(v, T.ownerId)).orderBy(desc(T.createdAt)).limit(200);
  if (!all.length) return [];
  const ids = all.map((x) => x.id);
  const [keywords, days, unread] = await Promise.all([
    db.select({ id: K.id, tracker: K.trackerId, handledDay: K.handledDay }).from(K).where(inArray(K.trackerId, ids)),
    daysOf(ids, addDays(today(), -48)),
    db.select({ id: A.trackerId, n: count() }).from(A).where(and(inArray(A.trackerId, ids), isNull(A.readAt), gte(A.createdAt, new Date(Date.now() - YEAR)))).groupBy(A.trackerId),
  ]);
  return all.map((x) => {
    const mine = keywords.filter((k) => k.tracker === x.id), latest = newest(x.latestDay, mine), end = latest ?? today();
    const lines = mine.map((k) => lineOf(days.get(k.id) ?? [], end)), at = lines.flatMap((l) => (l.position == null ? [] : [l.position]));
    return {
      id: x.id, owner: x.ownerId, property: x.property, country: x.country, device: x.device, latest, error: x.error, reading: mine.some((k) => !k.handledDay) && !x.error,
      keywords: mine.length, now: countUp(at), up: lines.filter((l) => (l.d7?.by ?? 0) > 0).length, down: lines.filter((l) => (l.d7?.by ?? 0) < 0).length,
      average: at.length ? Math.round((at.reduce((a, b) => a + b, 0) / at.length) * 10) / 10 : null,
      groups: GROUPS.map((g, i) => at.filter((p) => place(p) <= g.to && (!i || place(p) > GROUPS[i - 1].to)).length),
      unread: unread.find((u) => u.id === x.id)?.n ?? 0,
    };
  });
}

export async function keywordHistory(v: Viewer, id: string) {
  if (!isUuid(id)) return null;
  const [k] = await db.select({ id: K.id, keyword: K.keyword, target: K.targetUrl, tracker: K.trackerId, latest: T.latestDay }).from(K).innerJoin(T, eq(T.id, K.trackerId)).where(and(eq(K.id, id), owned(v, T.ownerId)));
  if (!k) return null;
  const days: Day[] = await db.select({ day: D.day, position: D.position, clicks: D.clicks, impressions: D.impressions, pages: D.pages }).from(D).where(eq(D.keywordId, id)).orderBy(D.day);
  return { ...k, days };
}

// ---------- alerts ----------

export type AlertRow = typeof A.$inferSelect;
export const PER_PAGE = 50;
export type AlertFilter = { tracker?: string; kind?: "good" | "bad" | "maps" | "unread" | ""; page?: number };
export async function listAlerts(v: Viewer, f: AlertFilter = {}): Promise<{ rows: AlertRow[]; total: number; unread: number; page: number; pages: number }> {
  const base = and(owned(v, A.ownerId), f.tracker ? eq(A.trackerId, f.tracker) : undefined, gte(A.createdAt, new Date(Date.now() - YEAR)));
  const kinds: Record<string, SQL | undefined> = { good: eq(A.up, true), bad: eq(A.up, false), maps: isNotNull(A.scheduleId), unread: isNull(A.readAt) };
  const where = and(base, f.kind ? kinds[f.kind] : undefined);
  const [[n], [u]] = await Promise.all([db.select({ n: count() }).from(A).where(where), db.select({ n: count() }).from(A).where(and(base, isNull(A.readAt)))]);
  const pages = Math.max(1, Math.ceil(n.n / PER_PAGE)), page = Math.min(pages, Math.max(1, f.page ?? 1));
  const rows = n.n ? await db.select().from(A).where(where).orderBy(desc(A.createdAt), desc(A.day), A.keyword, A.id).limit(PER_PAGE).offset((page - 1) * PER_PAGE) : [];
  return { rows, total: n.n, unread: u.n, page, pages };
}

/** Marks one alert, or every alert of a website or of the user, as read or unread. */
export async function markAlerts(v: Viewer, x: { id?: string; tracker?: string }, read: boolean): Promise<void> {
  if ((x.id && !isUuid(x.id)) || (x.tracker && !isUuid(x.tracker))) return;
  // "all" means the user's own, also for an admin who looks at everyone's
  const scope = x.id || x.tracker ? owned(v, A.ownerId) : eq(A.ownerId, v.id);
  await db.update(A).set({ readAt: read ? new Date() : null }).where(and(scope, x.id ? eq(A.id, x.id) : undefined, x.tracker ? eq(A.trackerId, x.tracker) : undefined, read ? isNull(A.readAt) : undefined));
}

// ---------- map scans ----------

export type MapSchedule = { id: string; owner: string | null; business: string; photo: string; keywords: string[]; points: number; active: boolean; next: string; rules: MapRules };
export async function listMapSchedules(v: Viewer): Promise<MapSchedule[]> {
  const rows = await db.select({ s: S, rules: t.rankMapRules.rules }).from(S).leftJoin(t.rankMapRules, eq(t.rankMapRules.scheduleId, S.id)).where(owned(v, S.createdBy)).orderBy(desc(S.active), S.nextRunAt).limit(200);
  return rows.map(({ s, rules }) => ({
    id: s.id, owner: s.createdBy, business: s.config.business.name, photo: s.config.business.photo ?? "", keywords: s.config.keywords, points: s.config.points.length, active: s.active, next: s.nextRunAt.toISOString(), rules: rules ?? NO_MAP_RULES,
  }));
}

export async function saveMapRules(v: Viewer, id: string, x: MapRules): Promise<void> {
  const [s] = isUuid(id) ? await db.select({ id: S.id }).from(S).where(and(eq(S.id, id), owned(v, S.createdBy))) : [];
  if (!s) throw new Error("That scheduled scan is not in your list.");
  const rules = { inApp: x.inApp === true, email: x.email === true } as MapRules;
  for (const r of MAP_RULES) {
    const got = x[r.id], by = Number(got?.by);
    if (!Number.isInteger(by) || by < r.min || by > r.max) throw new Error(`${r.label}: pick a whole number from ${r.min} to ${r.max}.`);
    rules[r.id] = { on: got.on === true, by };
  }
  if (MAP_RULES.some((r) => rules[r.id].on) && !rules.inApp && !rules.email) throw new Error("Pick where the alerts go: the app, email, or both.");
  await db.insert(t.rankMapRules).values({ scheduleId: id, rules }).onConflictDoUpdate({ target: t.rankMapRules.scheduleId, set: { rules: sql`excluded.rules` } });
}
