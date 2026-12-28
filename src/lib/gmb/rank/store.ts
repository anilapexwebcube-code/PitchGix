import "server-only";
// Rank alerts: reading and changing websites, keywords, rules and alerts. Every function checks whose row it is.
import { and, count, desc, eq, gte, inArray, isNull, isNotNull, lte, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { encrypt, randomToken } from "@/lib/crypto";
import { dropLink, guardNewLink } from "@/lib/share-links/store";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import { loadBusiness } from "../businesses";
import { plainName, sameGrid } from "../business-match";
import { listGscSites, loadLink } from "@/lib/site-audit/google";
import {
  ALL_RULES, COUNTRIES, DEVICES, GROUPS, MAP_RULES, MOST_KEYWORDS, MOST_TAGS, MOVES, NO_MAP_RULES, RULES, addDays, average, bandDays, cleanKeywords, cleanTags, countUp, groupOf,
  moved, retag, siteName, type BandDay, type Channels, type Counts, type Day, type Device, type Line, type MapRules, type Moved, type RuleId, type RuleSet,
} from "./rules";
import { cleanWords } from "./overview-rules";
import { topSearches, type Suggestion } from "./search-console";
import { isSlackHook } from "./mail";
import { nextMonday, saveLines, type Tracker } from "./work";

const T = t.rankTrackers, K = t.rankKeywords, D = t.rankDays, A = t.rankAlerts, S = t.gridSchedules;
const MOST_TRACKERS = 200, MOST_SLACK = 10, MOST_NOTES = 200, YEAR = 365 * 86_400_000;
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
  return topSearches(link, site, { country: okCountry(country) ? country : "", device: okDevice(device) ? device : "" }, today(), 1000);
}

export type Business = { id: string; name: string; city: string; website: string };
/** The user's businesses, to link one to a website. */
export async function listBusinessesOf(userId: string): Promise<Business[]> {
  const C = t.gmbClients;
  return db.select({ id: C.id, name: C.name, city: C.city, website: C.website }).from(C).where(eq(C.createdBy, userId)).orderBy(C.name).limit(1000);
}
async function ownBusiness(userId: string, id: string | null): Promise<string | null> {
  if (!id) return null;
  const [c] = isUuid(id) ? await db.select({ id: t.gmbClients.id }).from(t.gmbClients).where(and(eq(t.gmbClients.id, id), eq(t.gmbClients.createdBy, userId))) : [];
  if (!c) throw new Error("That business is not in the list any more.");
  return c.id;
}

export type MapLine = { keyword: string; /** average rank over the map; not in the top 20 counts as 21 */ avg: number | null; /** percent of the points in the top 3 */ top3: number; scanId: string; at: string; /** places better than the scan before it on the same points */ by: number | null };
/** The latest map scan of every keyword of a business, by plain keyword. The scans must be the owner's own. */
export async function mapLines(ownerId: string, clientId: string | null): Promise<Map<string, MapLine>> {
  const b = clientId ? await loadBusiness({ id: ownerId, role: "member" }, clientId) : null;
  return new Map((b?.trends ?? []).map((x) => {
    const was = x.history.filter((h) => h !== x.latest && sameGrid(h.grid, x.latest.grid)).at(-1), now = x.latest;
    return [plainName(x.keyword), {
      keyword: x.keyword, avg: now.avgRank, top3: now.measured ? Math.round((now.top3 / now.measured) * 100) : 0, scanId: now.scanId, at: now.at.toISOString(),
      by: was?.avgRank != null && now.avgRank != null ? Math.round((was.avgRank - now.avgRank) * 10) / 10 : null,
    }];
  }));
}

const nameOf = (raw: unknown) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
const TWICE = (site: string) => `You already follow ${siteName(site)} for this country and device. Give this one another name, or open the first one to add keywords.`;
function tagList(raw: unknown): string[] {
  const tags = cleanTags(Array.isArray(raw) ? raw : []);
  if (tags.length > MOST_TAGS) throw new Error(`Up to ${MOST_TAGS} tags fit.`);
  return tags;
}

export type NewTracker = { link: string; site: string; country: string; device: string; keywords: string[]; threshold: number; email: boolean; inApp: boolean; name: string; tags: string[]; clientId: string; weekly: boolean };
export async function addTracker(userId: string, x: NewTracker): Promise<{ id: string; keywords: number }> {
  const keywords = cleanKeywords(x.keywords.map(String));
  if (!keywords.length) throw new Error("Pick at least one keyword.");
  if (keywords.length > MOST_KEYWORDS) throw new Error(`Pick up to ${MOST_KEYWORDS.toLocaleString("en-US")} keywords.`);
  if (!okCountry(x.country) || !okDevice(x.device)) throw new Error("Pick a country and a device from the list.");
  if (!x.email && !x.inApp) throw new Error("Pick where the alerts go: email, the app, or both.");
  const link = isUuid(x.link) ? await loadLink(x.link, userId) : null;
  if (!link) throw new Error("That Google account is not connected any more. Connect it again.");
  if (!(await listGscSites(link, "")).includes(x.site)) throw new Error("That website is not in this Search Console account.");
  const [n] = await db.select({ n: count() }).from(T).where(eq(T.ownerId, userId));
  if (n.n >= MOST_TRACKERS) throw new Error(`You can follow up to ${MOST_TRACKERS} websites. Delete one first.`);
  const clientId = await ownBusiness(userId, x.clientId || null), tags = tagList(x.tags);
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(T).values({
      name: nameOf(x.name), tags, clientId, weeklyAt: x.weekly ? nextMonday() : null,
      ownerId: userId, linkId: link.id, property: x.site, country: x.country, device: x.device as Device, rules: ALL_RULES,
      threshold: (MOVES as readonly number[]).includes(x.threshold) ? x.threshold : 5, channels: { email: !!x.email, inApp: !!x.inApp },
    }).onConflictDoNothing().returning({ id: T.id });
    if (!row) throw new Error(TWICE(x.site));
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

export type RulesInput = { rules: RuleSet; threshold: number; channels: Channels; /** a summary every Monday */ weekly: boolean };
export async function saveRules(tr: Tracker, x: RulesInput): Promise<void> {
  const rules = Object.fromEntries(RULES.map((r) => [r.id, x.rules?.[r.id] === true])) as RuleSet;
  const channels: Channels = { inApp: x.channels?.inApp === true, email: x.channels?.email === true };
  if (!(MOVES as readonly number[]).includes(x.threshold)) throw new Error("Pick a number of places from the list.");
  const weeklyAt = x.weekly !== true ? null : tr.weeklyAt ?? nextMonday();
  await db.update(T).set({ rules, channels, threshold: x.threshold, weeklyAt, sendError: "" }).where(eq(T.id, tr.id));
}

export type SettingsInput = { name: string; tags: string[]; clientId: string };
export async function saveSettings(tr: Tracker, x: SettingsInput): Promise<void> {
  const name = nameOf(x.name);
  const clientId = x.clientId === tr.clientId ? tr.clientId : await ownBusiness(tr.ownerId, x.clientId || null);
  try {
    await db.update(T).set({ name, tags: tagList(x.tags), clientId }).where(eq(T.id, tr.id));
  } catch (e) {
    if (/rank_trackers_owner_name_uq/.test(String((e as { cause?: unknown }).cause ?? e))) throw new Error(TWICE(tr.property), { cause: e });
    throw e;
  }
}

/** The words that make a search a brand search or a local one; null = the suggested words again. */
export async function saveWords(tr: Tracker, kind: "brand" | "area", raw: unknown): Promise<void> {
  const words = Array.isArray(raw) ? cleanWords(raw, kind === "brand" ? 4 : 3) : null;
  await db.update(T).set(kind === "brand" ? { brandWords: words } : { areaWords: words }).where(eq(T.id, tr.id));
}

/** The client's link: made once, gone when it is switched off. */
export async function setShare(tr: Tracker, on: boolean): Promise<string | null> {
  if (on && tr.shareToken) return tr.shareToken;
  const token = on ? randomToken(24) : null;
  await db.update(T).set({ shareToken: token }).where(eq(T.id, tr.id));
  if (token) await guardNewLink(token, tr.ownerId); else await dropLink(tr.shareToken);
  return token;
}

const uuids = (raw: unknown, most: number) => (Array.isArray(raw) ? [...new Set(raw)].filter(isUuid).slice(0, most) : []);
/** Adds and takes away tags on many websites at once. */
export async function tagTrackers(v: Viewer, ids: unknown, add: unknown, drop: unknown): Promise<number> {
  const plus = tagList(add), minus = tagList(drop), rows = await db.select({ id: T.id, tags: T.tags }).from(T).where(and(inArray(T.id, uuids(ids, 500)), owned(v, T.ownerId)));
  for (const r of rows) await db.update(T).set({ tags: retag(r.tags, plus, minus) }).where(eq(T.id, r.id));
  return rows.length;
}
export async function deleteTrackers(v: Viewer, ids: unknown): Promise<string[]> {
  const gone = await db.delete(T).where(and(inArray(T.id, uuids(ids, 500)), owned(v, T.ownerId))).returning({ property: T.property });
  return gone.map((x) => siteName(x.property));
}
export async function tagKeywords(tr: Tracker, ids: unknown, add: unknown, drop: unknown): Promise<number> {
  const plus = tagList(add), minus = tagList(drop), rows = await db.select({ id: K.id, tags: K.tags }).from(K).where(and(inArray(K.id, uuids(ids, MOST_KEYWORDS)), eq(K.trackerId, tr.id)));
  const next = rows.map((r) => ({ id: r.id, tags: retag(r.tags, plus, minus) }));
  if (next.length) await db.execute(sql`UPDATE rank_keywords k SET tags = x.tags FROM jsonb_to_recordset(${JSON.stringify(next)}::jsonb) AS x(id uuid, tags jsonb) WHERE k.id = x.id`);
  return rows.length;
}
export async function deleteKeywords(tr: Tracker, ids: unknown): Promise<number> {
  return (await db.delete(K).where(and(inArray(K.id, uuids(ids, MOST_KEYWORDS)), eq(K.trackerId, tr.id))).returning({ id: K.id })).length;
}

// ---------- notes on the charts ----------

export type Note = { id: string; day: string; text: string; by: string | null };
export async function listNotes(trackerId: string): Promise<Note[]> {
  const N = t.rankNotes;
  return db.select({ id: N.id, day: N.day, text: N.text, by: t.users.name }).from(N).leftJoin(t.users, eq(t.users.id, N.createdBy)).where(eq(N.trackerId, trackerId)).orderBy(desc(N.day), desc(N.createdAt)).limit(MOST_NOTES);
}
export async function addNote(tr: Tracker, userId: string, day: string, raw: string): Promise<void> {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || addDays(day, 0) !== day) throw new Error("Pick a day.");
  if (day > addDays(today(), 1)) throw new Error("Pick a day that is not in the future.");
  if (!text) throw new Error("Write what happened on that day.");
  if (text.length > 200) throw new Error("Keep the note under 200 letters.");
  const [n] = await db.select({ n: count() }).from(t.rankNotes).where(eq(t.rankNotes.trackerId, tr.id));
  if (n.n >= MOST_NOTES) throw new Error(`A website can have up to ${MOST_NOTES} notes. Delete an old one first.`);
  await db.insert(t.rankNotes).values({ trackerId: tr.id, day, text, createdBy: userId });
}
/** False = it was gone already. */
export async function removeNote(tr: Tracker, id: string): Promise<boolean> {
  return isUuid(id) && (await db.delete(t.rankNotes).where(and(eq(t.rankNotes.id, id), eq(t.rankNotes.trackerId, tr.id))).returning({ id: t.rankNotes.id })).length > 0;
}

// ---------- where alerts go ----------

const C = t.rankSlack;
export type SlackChannel = { id: string; name: string; trackers: string[] | null; rules: RuleId[]; maps: boolean; weekly: boolean; paused: boolean; error: string };
export async function listSlack(userId: string): Promise<SlackChannel[]> {
  return db.select({ id: C.id, name: C.name, trackers: C.trackers, rules: C.rules, maps: C.maps, weekly: C.weekly, paused: C.paused, error: C.error }).from(C).where(eq(C.ownerId, userId)).orderBy(C.createdAt);
}
export type SlackInput = { name: string; /** "" = keep the saved one */ hook: string; trackers: string[] | null; rules: string[]; maps: boolean; weekly: boolean };
/** Gives back the channel's name. */
export async function saveSlack(userId: string, id: string, x: SlackInput): Promise<string> {
  const name = nameOf(x.name).slice(0, 40), hook = String(x.hook ?? "").trim();
  if (!name) throw new Error("Give the channel a name, such as seo-team.");
  if (hook ? !isSlackHook(hook) : !id) throw new Error("Paste the webhook address from Slack. It starts with https://hooks.slack.com/services/.");
  const rules = RULES.map((r) => r.id).filter((r) => Array.isArray(x.rules) && x.rules.includes(r)), wanted = x.trackers === null ? null : uuids(x.trackers, 500);
  const trackers = wanted && (await db.select({ id: T.id }).from(T).where(and(inArray(T.id, wanted), eq(T.ownerId, userId)))).map((r) => r.id);
  if (trackers && !trackers.length && x.maps !== true) throw new Error("Pick at least one website, or all of them.");
  if (!rules.length && x.maps !== true && x.weekly !== true) throw new Error("Pick what this channel gets.");
  const set = { name, trackers, rules, maps: x.maps === true, weekly: x.weekly === true, ...(hook ? { hookEnc: encrypt(hook), fails: 0, error: "", paused: false } : {}) };
  if (id) {
    const done = isUuid(id) ? await db.update(C).set(set).where(and(eq(C.id, id), eq(C.ownerId, userId))).returning({ name: C.name }) : [];
    if (!done.length) throw new Error("That channel is not in your list any more.");
    if (hook) await forgetProblem(userId, done);
    return name;
  }
  const [n] = await db.select({ n: count() }).from(C).where(eq(C.ownerId, userId));
  if (n.n >= MOST_SLACK) throw new Error(`Up to ${MOST_SLACK} Slack channels fit. Delete one first.`);
  await db.insert(C).values({ ownerId: userId, hookEnc: encrypt(hook), ...set });
  return name;
}
/** The website followed for a business, for its page: the newest one, if there are several. */
export async function siteOfBusiness(v: Viewer, clientId: string): Promise<{ id: string; site: string } | null> {
  const [r] = isUuid(clientId) ? await db.select({ id: T.id, site: T.property }).from(T).where(and(eq(T.clientId, clientId), owned(v, T.ownerId))).orderBy(desc(T.createdAt)).limit(1) : [];
  return r ? { id: r.id, site: siteName(r.site) } : null;
}
/** A problem with a channel is also written on the websites it serves: gone once the channel is changed. */
const forgetProblem = (userId: string, names: { name: string }[]) => Promise.all(names.map(({ name }) => db.update(T).set({ sendError: "" }).where(and(eq(T.ownerId, userId), sql`strpos(${T.sendError}, ${name + ": "}) > 0`))));
/** Both give back the channel's name; null = it was gone already. */
export async function pauseSlack(userId: string, id: string, paused: boolean): Promise<string | null> {
  const done = !isUuid(id) ? [] : await db.update(C).set({ paused, ...(paused ? {} : { fails: 0, error: "" }) }).where(and(eq(C.id, id), eq(C.ownerId, userId))).returning({ name: C.name });
  await forgetProblem(userId, done);
  return done[0]?.name ?? null;
}
export async function removeSlack(userId: string, id: string): Promise<string | null> {
  const done = !isUuid(id) ? [] : await db.delete(C).where(and(eq(C.id, id), eq(C.ownerId, userId))).returning({ name: C.name });
  await forgetProblem(userId, done);
  return done[0]?.name ?? null;
}
export async function emailOn(userId: string): Promise<boolean> {
  const [p] = await db.select({ email: t.rankPrefs.email }).from(t.rankPrefs).where(eq(t.rankPrefs.userId, userId));
  return p?.email ?? true;
}
export async function setEmail(userId: string, email: boolean): Promise<void> {
  await db.insert(t.rankPrefs).values({ userId, email }).onConflictDoUpdate({ target: t.rankPrefs.userId, set: { email } });
}

// ---------- what the pages show ----------

const newest = (day: string | null, keywords: { handledDay: string | null }[]) => keywords.reduce<string | null>((a, k) => (k.handledDay && (!a || k.handledDay > a) ? k.handledDay : a), day);
const NO_LINE: Line = { position: null, day: "", page: "", d1: null, d3: null, d7: null, d30: null, impressions: 0, clicks: 0, trend: [], split: 0, before: null };

/** How many keywords were in each group, day by day, counted by the database. */
async function bandsOf(trackerId: string, keywords: number, latest: string, days: number): Promise<BandDay[]> {
  const p = sql`greatest(1, round(${D.position}))`;
  const n = GROUPS.map((g, i) => sql<number>`count(*) filter (where ${p} > ${i ? GROUPS[i - 1].to : 0} ${g.to === Infinity ? sql`` : sql`and ${p} <= ${g.to}`})::int`);
  const rows = await db.select({ day: D.day, a: n[0], b: n[1], c: n[2], d: n[3], e: n[4], f: n[5] }).from(D).innerJoin(K, eq(K.id, D.keywordId))
    .where(and(eq(K.trackerId, trackerId), gte(D.day, addDays(latest, 1 - days)), lte(D.day, latest))).groupBy(D.day);
  return bandDays(new Map(rows.map((r) => [r.day, [r.a, r.b, r.c, r.d, r.e, r.f]])), keywords, latest, days);
}

export type KeywordRow = Line & { id: string; keyword: string; target: string; tags: string[]; reading: boolean; map: MapLine | null };
export type TrackerView = {
  rows: KeywordRow[]; now: Counts; before: Counts; average: number | null; averageBefore: number | null; moved: Moved; bands: BandDay[]; latest: string | null;
  /** the linked business and its scanned keywords that are not followed here */
  business: { id: string; name: string } | null; onlyMaps: MapLine[];
};
export async function trackerView(tr: Tracker): Promise<TrackerView> {
  let keywords = await db.select().from(K).where(eq(K.trackerId, tr.id)).orderBy(K.createdAt, K.keyword);
  // a read that finishes while the page loads: its keywords already know a newer day than the website's own row
  const latest = newest(tr.latestDay, keywords);
  if (latest && keywords.some((k) => k.handledDay && !k.line)) {
    await saveLines(tr.id, latest);
    keywords = await db.select().from(K).where(eq(K.trackerId, tr.id)).orderBy(K.createdAt, K.keyword);
  }
  const [bands, maps, [business]] = await Promise.all([
    latest ? bandsOf(tr.id, keywords.length, latest, 90) : [], mapLines(tr.ownerId, tr.clientId),
    tr.clientId ? db.select({ id: t.gmbClients.id, name: t.gmbClients.name }).from(t.gmbClients).where(eq(t.gmbClients.id, tr.clientId)) : [],
  ]);
  const rows = keywords.map((k) => ({ ...(k.line ?? NO_LINE), id: k.id, keyword: k.keyword, target: k.targetUrl, tags: k.tags, reading: !k.handledDay, map: maps.get(plainName(k.keyword)) ?? null }));
  const have = new Set(rows.map((r) => plainName(r.keyword))), at = rows.map((r) => r.position), was = rows.map((r) => r.before);
  return {
    rows, latest, bands, now: countUp(at), before: countUp(was), average: average(at), averageBefore: average(was), moved: moved(rows),
    business: business ?? null, onlyMaps: [...maps].filter(([k]) => !have.has(k)).map(([, m]) => m),
  };
}

export type TrackerCard = {
  id: string; owner: string; name: string; property: string; country: string; device: Device; tags: string[]; business: string; latest: string | null; error: string; reading: boolean;
  keywords: number; now: Counts; moved: Moved; average: number | null; averageBefore: number | null; groups: number[]; unread: number;
};
export async function listTrackers(v: Viewer): Promise<TrackerCard[]> {
  const all = await db.select({ x: T, business: t.gmbClients.name }).from(T).leftJoin(t.gmbClients, eq(t.gmbClients.id, T.clientId)).where(owned(v, T.ownerId)).orderBy(desc(T.createdAt)).limit(500);
  if (!all.length) return [];
  const ids = all.map(({ x }) => x.id);
  const [keywords, unread] = await Promise.all([
    db.select({ tracker: K.trackerId, handledDay: K.handledDay, position: sql<number | null>`(${K.line}->>'position')::float8`, before: sql<number | null>`(${K.line}->>'before')::float8`, by: sql<number | null>`(${K.line}->'d7'->>'by')::float8` }).from(K).where(inArray(K.trackerId, ids)),
    db.select({ id: A.trackerId, n: count() }).from(A).where(and(inArray(A.trackerId, ids), isNull(A.readAt), gte(A.createdAt, new Date(Date.now() - YEAR)))).groupBy(A.trackerId),
  ]);
  const by = Map.groupBy(keywords, (k) => k.tracker);
  return all.map(({ x, business }) => {
    const mine = by.get(x.id) ?? [], at = mine.flatMap((k) => (k.position == null ? [] : [k.position])), groups = GROUPS.map(() => 0);
    for (const p of at) groups[groupOf(p)]++;
    return {
      id: x.id, owner: x.ownerId, name: x.name, property: x.property, country: x.country, device: x.device, tags: x.tags, business: business ?? "", latest: newest(x.latestDay, mine), error: x.error,
      reading: mine.some((k) => !k.handledDay) && !x.error, keywords: mine.length, now: countUp(at), moved: moved(mine.map((k) => ({ d7: k.by == null ? null : { by: k.by, thin: false } }))),
      average: average(at), averageBefore: average(mine.map((k) => k.before)), groups, unread: unread.find((u) => u.id === x.id)?.n ?? 0,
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
