import "server-only";
// Search Console and Google Analytics 4 for a site audit: free Google APIs, read-only scopes, one Google sign-in.
// It uses the Google OAuth client saved in Settings and the same redirect address as Gmail (/api/oauth/google/callback),
// so nothing new has to be registered there. The Google Cloud project needs these APIs switched on:
// Google Search Console API, Google Analytics Data API, Google Analytics Admin API.
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import type { GaData, GscData, GscRow } from "./types";

export const DATA_SCOPES = [
  "openid", "email",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
];
const REDIRECT = () => `${env.appUrl}/api/oauth/google/callback`;

async function client() {
  const s = await getSettings();
  if (!s.googleClientId || !s.googleClientSecretEnc) throw new Error("Google sign-in is not set up. An admin can add the Google OAuth client in Settings.");
  return { id: s.googleClientId, secret: decrypt(s.googleClientSecretEnc) };
}

export async function dataAuthUrl(state: string, hint?: string) {
  const c = await client();
  const q = new URLSearchParams({ client_id: c.id, redirect_uri: REDIRECT(), response_type: "code", scope: DATA_SCOPES.join(" "), access_type: "offline", prompt: "consent", state });
  if (hint) q.set("login_hint", hint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export class GoogleAuthError extends Error {}

async function token(body: Record<string, string>) {
  const c = await client();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...body }), signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    const msg = `Google: ${j.error_description || j.error || res.status}`;
    throw j.error === "invalid_grant" ? new GoogleAuthError("Google access was removed or expired. Connect the Google account again.") : new Error(msg);
  }
  return j;
}

/** Trades the sign-in code for a refresh token and the account's email. */
export async function exchangeDataCode(code: string) {
  const j = await token({ grant_type: "authorization_code", code, redirect_uri: REDIRECT() });
  if (!j.refresh_token) throw new Error("Google did not return a refresh token. Remove PitchGix from your Google account's third-party access and connect again.");
  const scopes = j.scope ?? "";
  if (!scopes.includes("webmasters.readonly") && !scopes.includes("analytics.readonly")) throw new Error("Tick Search Console or Analytics on Google's consent screen: without one of them there is nothing to read.");
  const me = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${j.access_token}` }, signal: AbortSignal.timeout(10_000) }).then((r) => r.json() as Promise<{ email?: string }>).catch(() => ({ email: "" }));
  if (!me.email) throw new Error("Could not read the Google account's email address.");
  return { email: me.email.toLowerCase(), refreshToken: j.refresh_token, scopes };
}

export type GoogleLink = typeof t.googleLinks.$inferSelect;
const cache = new Map<string, { token: string; until: number }>();

async function access(link: GoogleLink): Promise<string> {
  const hit = cache.get(link.id);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  try {
    const j = await token({ grant_type: "refresh_token", refresh_token: decrypt(link.refreshEnc) });
    cache.set(link.id, { token: j.access_token!, until: Date.now() + (j.expires_in ?? 3600) * 1000 });
    if (link.lastError) await db.update(t.googleLinks).set({ lastError: null }).where(eq(t.googleLinks.id, link.id));
    return j.access_token!;
  } catch (e) {
    await db.update(t.googleLinks).set({ lastError: (e as Error).message.slice(0, 300) }).where(eq(t.googleLinks.id, link.id));
    throw e;
  }
}

/**
 * Google's "X API has not been used in project N before or it is disabled" in plain words, with the page that
 * switches it on (shown as links by GoogleErrorText). Analytics needs its Data API as well as the Admin API.
 */
export function apiOffMessage(m: string): string {
  const name = /^(.+?) has not been used/i.exec(m)?.[1]?.trim() || "A Google API";
  const service = /apis\/api\/([a-z0-9.-]+\.googleapis\.com)/i.exec(m)?.[1];
  const project = /project[= ](\d{5,})/i.exec(m)?.[1];
  const page = (svc: string) => `https://console.cloud.google.com/apis/library/${svc}${project ? `?project=${project}` : ""}`;
  const pages = service ? [page(service), ...(service === "analyticsadmin.googleapis.com" ? [page("analyticsdata.googleapis.com")] : [])] : [];
  return `${name} is switched off in the Google Cloud project PitchGix signs in with. `
    + `Switch it on${pages.length > 1 ? ", and the Analytics Data API too" : ""}, wait a minute, then reload this page.${pages.length ? " " + pages.join(" ") : ""}`;
}

async function call<T>(link: GoogleLink, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET", signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${await access(link)}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; status?: string } };
  if (!res.ok) {
    const m = j.error?.message || `HTTP ${res.status}`;
    if (/has not been used|is disabled|SERVICE_DISABLED/i.test(m)) throw new Error(apiOffMessage(m));
    throw new Error(`Google: ${m}`);
  }
  return j;
}

/** The linked account, if it belongs to this user (or the viewer is an admin, who may read anyone's link). */
export async function loadLink(id: string, ownerId: string | null): Promise<GoogleLink | null> {
  const [l] = await db.select().from(t.googleLinks).where(ownerId ? and(eq(t.googleLinks.id, id), eq(t.googleLinks.ownerId, ownerId)) : eq(t.googleLinks.id, id));
  return l ?? null;
}

export async function saveLink(ownerId: string, a: { email: string; refreshToken: string; scopes: string }) {
  const [row] = await db.insert(t.googleLinks).values({ ownerId, email: a.email, refreshEnc: encrypt(a.refreshToken), scopes: a.scopes })
    .onConflictDoUpdate({ target: [t.googleLinks.ownerId, t.googleLinks.email], set: { refreshEnc: encrypt(a.refreshToken), scopes: a.scopes, lastError: null } })
    .returning({ id: t.googleLinks.id });
  return row.id;
}

/** Search Console properties the account can read, best match for the domain first. */
export async function listGscSites(link: GoogleLink, domain: string) {
  const j = await call<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>(link, "https://www.googleapis.com/webmasters/v3/sites");
  const ok = (j.siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser");
  const score = (u: string) => (u === `sc-domain:${domain}` ? 3 : u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") === domain ? 2 : u.includes(domain) ? 1 : 0);
  return ok.map((s) => s.siteUrl).sort((a, b) => score(b) - score(a));
}

/** GA4 properties the account can read. */
export async function listGaProperties(link: GoogleLink) {
  const j = await call<{ accountSummaries?: { displayName: string; propertySummaries?: { property: string; displayName: string }[] }[] }>(link, "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200");
  return (j.accountSummaries ?? []).flatMap((a) => (a.propertySummaries ?? []).map((p) => ({ id: p.property, name: `${p.displayName} (${a.displayName})` })));
}

const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
type Raw = { rows?: { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }[] };
const rows = (r: Raw): GscRow[] => (r.rows ?? []).map((x) => ({ key: x.keys?.join(" | ") ?? "", clicks: x.clicks, impressions: x.impressions, ctr: x.ctr, position: Math.round(x.position * 10) / 10 }));
const tot = (r: Raw) => { const x = r.rows?.[0]; return x ? { clicks: x.clicks, impressions: x.impressions, ctr: x.ctr, position: Math.round(x.position * 10) / 10 } : { clicks: 0, impressions: 0, ctr: 0, position: 0 }; };

/** What Google knows about one page: is it in the index, and when was it last read. Google allows 2,000 a day for each website. */
export async function inspectUrl(link: GoogleLink, site: string, url: string): Promise<GscData["inspected"][number]> {
  const j = await call<{ inspectionResult?: { indexStatusResult?: { verdict?: string; coverageState?: string; googleCanonical?: string; userCanonical?: string; lastCrawlTime?: string } } }>(
    link, "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", { inspectionUrl: url, siteUrl: site });
  const s = j.inspectionResult?.indexStatusResult ?? {};
  return { url, verdict: s.verdict ?? "", coverage: s.coverageState ?? "", googleCanonical: s.googleCanonical ?? "", userCanonical: s.userCanonical ?? "", lastCrawl: s.lastCrawlTime ?? "" };
}

/** Last 28 days (ending 3 days ago, as Search Console runs behind) against the 28 before, plus what the checks need. */
export async function readGsc(link: GoogleLink, site: string, inspect: string[]): Promise<GscData> {
  const base = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
  const q = (startDate: string, endDate: string, dimensions: string[], rowLimit = 250) => call<Raw>(link, base, { startDate, endDate, dimensions, rowLimit, type: "web" });
  const [to, from, pTo, pFrom] = [day(3), day(30), day(31), day(58)];
  const [now, before, queries, prevQueries, pages, shown, pairs] = await Promise.all([
    q(from, to, []), q(pFrom, pTo, []), q(from, to, ["query"], 100), q(pFrom, pTo, ["query"], 1000),
    q(from, to, ["page"], 100), q(day(93), to, ["page"], 25_000), q(from, to, ["query", "page"], 25_000),
  ]);
  const prev = new Map(rows(prevQueries).map((r) => [r.key, r.position]));
  const byQuery = new Map<string, { url: string; impressions: number; position: number }[]>();
  for (const r of pairs.rows ?? []) {
    const [query, url] = r.keys ?? [];
    if (!query || !url) continue;
    const list = byQuery.get(query) ?? [];
    list.push({ url, impressions: r.impressions, position: Math.round(r.position * 10) / 10 });
    byQuery.set(query, list);
  }
  // our rule: a search with 50+ views where two or more pages each get at least a fifth of them
  const cannibal = [...byQuery].map(([query, ps]) => ({ query, impressions: ps.reduce((a, p) => a + p.impressions, 0), pages: ps.sort((a, b) => b.impressions - a.impressions) }))
    .filter((c) => c.impressions >= 50 && c.pages.filter((p) => p.impressions >= c.impressions / 5).length >= 2)
    .sort((a, b) => b.impressions - a.impressions).slice(0, 20)
    .map((c) => ({ ...c, pages: c.pages.filter((p) => p.impressions >= c.impressions / 5).slice(0, 5) }));
  const inspected: GscData["inspected"] = [];
  for (const url of inspect.slice(0, 10)) {
    try {
      inspected.push(await inspectUrl(link, site, url));
    } catch { /* inspection has a daily quota; the rest of the data still counts */ }
  }
  return {
    site, from, to, totals: tot(now), before: tot(before),
    queries: rows(queries).map((r) => ({ ...r, prevPosition: prev.get(r.key) ?? null })),
    pages: rows(pages), shown90: Object.fromEntries(rows(shown).map((r) => [r.key, r.impressions])), cannibal, inspected,
  };
}

export type GscDay = { day: string; clicks: number; impressions: number; position: number };
/** One Search Console report. Rank alerts asks for its own (lib/gmb/rank/search-console.ts). */
export const analytics = (link: GoogleLink, site: string, body: object) => call<Raw>(link, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { type: "web", ...body });

/** A property's clicks, views and position day by day. Google leaves out days without views and days it has not finished. */
export async function gscDays(link: GoogleLink, site: string, startDate: string, endDate: string): Promise<GscDay[]> {
  const r = await analytics(link, site, { startDate, endDate, dimensions: ["date"], rowLimit: 1000 });
  return (r.rows ?? []).map((x) => ({ day: x.keys?.[0] ?? "", clicks: x.clicks, impressions: x.impressions, position: x.position })).filter((x) => x.day).sort((a, b) => a.day.localeCompare(b.day));
}

/** The search that brought the most clicks. */
export async function gscTopQuery(link: GoogleLink, site: string, startDate: string, endDate: string): Promise<GscRow | null> {
  return rows(await analytics(link, site, { startDate, endDate, dimensions: ["query"], rowLimit: 1 }))[0] ?? null;
}

type GaRaw = { rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[] };
const num = (v?: string) => Number(v ?? 0) || 0;

export async function readGa(link: GoogleLink, property: string, name: string): Promise<GaData> {
  const url = `https://analyticsdata.googleapis.com/v1beta/${property}:runReport`;
  const report = (dateRanges: { startDate: string; endDate: string }[], dimensions: string[], metrics: string[], limit = 10) =>
    call<GaRaw>(link, url, { dateRanges, dimensions: dimensions.map((n) => ({ name: n })), metrics: metrics.map((n) => ({ name: n })), limit, ...(dimensions.length ? { orderBys: [{ metric: { metricName: metrics[0] }, desc: true }] } : {}) });
  const now = [{ startDate: "28daysAgo", endDate: "yesterday" }], before = [{ startDate: "56daysAgo", endDate: "29daysAgo" }];
  const [t1, t0, ch, lp] = await Promise.all([
    report(now, [], ["sessions", "totalUsers", "engagedSessions", "keyEvents"]),
    report(before, [], ["sessions", "totalUsers"]),
    report(now, ["sessionDefaultChannelGroup"], ["sessions"]),
    report(now, ["landingPage"], ["sessions", "engagementRate"]),
  ]);
  const m = (r: GaRaw, i: number) => num(r.rows?.[0]?.metricValues?.[i]?.value);
  return {
    property, name, from: day(28), to: day(1),
    totals: { sessions: m(t1, 0), users: m(t1, 1), engaged: m(t1, 2), conversions: m(t1, 3) },
    before: { sessions: m(t0, 0), users: m(t0, 1) },
    channels: (ch.rows ?? []).map((r) => ({ name: r.dimensionValues?.[0]?.value ?? "", sessions: num(r.metricValues?.[0]?.value) })),
    landing: (lp.rows ?? []).map((r) => ({ path: r.dimensionValues?.[0]?.value ?? "", sessions: num(r.metricValues?.[0]?.value), engagementRate: Math.round(num(r.metricValues?.[1]?.value) * 100) })),
  };
}

/** Whether an admin has saved the Google OAuth client (without it, "Connect Google" cannot work). */
export async function googleReady(): Promise<boolean> {
  const s = await getSettings();
  return !!(s.googleClientId && s.googleClientSecretEnc);
}

export type GoogleOptions = {
  email: string; lastError: string | null; hasGsc: boolean; hasGa: boolean;
  gsc: string[]; ga: { id: string; name: string }[]; gscErr: string; gaErr: string;
};

/** The linked account and the properties it can read, for the set-up step and the Settings tab. Null when nothing is linked. */
export async function googleOptions(linkId: string, ownerId: string | null, domain: string): Promise<GoogleOptions | null> {
  const link = await loadLink(linkId, ownerId);
  if (!link) return null;
  const hasGsc = link.scopes.includes("webmasters"), hasGa = link.scopes.includes("analytics");
  let gscErr = "", gaErr = "";
  const [gsc, ga] = await Promise.all([
    hasGsc ? listGscSites(link, domain).catch((e) => { gscErr = (e as Error).message; return [] as string[]; }) : Promise.resolve([] as string[]),
    hasGa ? listGaProperties(link).catch((e) => { gaErr = (e as Error).message; return [] as { id: string; name: string }[]; }) : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  return { email: link.email, lastError: link.lastError, hasGsc, hasGa, gsc, ga, gscErr, gaErr };
}

/** The workspace's Google OAuth client, its token call and the shared redirect address, for the Business Profile sign-in. */
export { client as googleClient, token as googleToken, REDIRECT as googleRedirect };
