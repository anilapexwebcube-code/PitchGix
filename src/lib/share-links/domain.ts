// A person's own report domain (report.agency.com): kept as brand:domain:<user id> in `settings`, checked over DNS and then
// over https, and switched off again when it stops pointing here.
import "server-only";
import { randomBytes } from "node:crypto";
import dns from "node:dns/promises";
import { and, eq, like, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { sign, verify } from "@/lib/crypto";
import { env } from "@/lib/env";
import { safeGetOnce } from "@/lib/gmb/safe-fetch";
import { isPublicBase } from "@/lib/tracking";
import { reportHost, type ReportDomain } from "./rules";

const PREFIX = "brand:domain:", keyOf = (userId: string) => PREFIX + userId;
const HOUR = 3_600_000;

function parse(v: unknown): ReportDomain | null {
  const x = v as Partial<ReportDomain> | null | undefined;
  if (!x || typeof x.host !== "string" || reportHost(x.host) !== x.host) return null;
  return { host: x.host, state: x.state === "live" || x.state === "https" ? x.state : "dns", note: String(x.note ?? ""), addedAt: String(x.addedAt ?? ""), checkedAt: x.checkedAt ?? null };
}
export async function domainOf(userId: string): Promise<ReportDomain | null> {
  const [r] = await db.select({ v: t.settings.value }).from(t.settings).where(eq(t.settings.key, keyOf(userId)));
  return parse(r?.v);
}
/** The host client links use now; a link never fails over it. */
export const liveHostOf = async (userId: string): Promise<string | null> => {
  const d = await domainOf(userId).catch((e) => { console.error("[report domain]", e); return null; });
  return d?.state === "live" ? d.host : null;
};
const all = async () => (await db.select({ key: t.settings.key, v: t.settings.value }).from(t.settings).where(like(t.settings.key, `${PREFIX}%`)))
  .flatMap((r) => { const d = parse(r.v); return d ? [{ userId: r.key.slice(PREFIX.length), d }] : []; });
const save = (userId: string, d: ReportDomain) =>
  db.insert(t.settings).values({ key: keyOf(userId), value: d }).onConflictDoUpdate({ target: t.settings.key, set: { value: d, updatedAt: new Date() } });

// ---------- which requests come in on a report domain (the proxy asks on every request) ----------

let known: { at: number; hosts: Set<string> } | null = null;
const hostName = (h: string) => h.toLowerCase().replace(/:\d+$/, "");
/** True for a host someone added as a report domain. The list is read at most once in 30 seconds. */
export async function isReportHost(header: string | null): Promise<boolean> {
  const h = hostName(header ?? "");
  // every report domain starts with report. or reports.: nothing to look up for the app's own address
  if (!/^reports?\./.test(h) || h === appHost()) return false;
  if (!known || Date.now() - known.at > 30_000) {
    try { known = { at: Date.now(), hosts: new Set((await all()).map((x) => x.d.host)) }; }
    catch (e) { console.error("[report domain] hosts", e); if (!known) return false; }
  }
  return known.hosts.has(h);
}

// ---------- the record to add ----------

const appHost = () => { try { return new URL(env.appUrl).hostname.toLowerCase(); } catch { return ""; } };
/** What the CNAME record points at: REPORT_DOMAIN_TARGET, else this app's own address. null while it only runs locally. */
export const cnameTarget = (): string | null => process.env.REPORT_DOMAIN_TARGET?.trim().toLowerCase().replace(/\.$/, "") || (isPublicBase(env.appUrl) ? appHost() : null);

export async function addDomain(userId: string, typed: string): Promise<ReportDomain> {
  const host = reportHost(typed);
  if (!host) throw new Error("Type just your domain, like youragency.com.");
  if (host === appHost() || host === `report.${appHost()}`) throw new Error("That is the address of PitchGix itself. Use your agency's own domain.");
  const d: ReportDomain = { host, state: "dns", note: "", addedAt: new Date().toISOString(), checkedAt: null };
  const old = await domainOf(userId);
  if (old?.host === host) return old;
  await save(userId, d);
  known = null;
  if (old) await leaveHosting(old.host, userId);
  return d;
}
export async function removeDomain(userId: string): Promise<void> {
  const d = await domainOf(userId);
  await db.delete(t.settings).where(eq(t.settings.key, keyOf(userId)));
  known = null;
  if (d) await leaveHosting(d.host, userId);
}

// ---------- the check ----------

/** "" when the name points at us, else what the lookup found instead. */
export async function pointsHere(host: string, target: string): Promise<string> {
  const code = (e: unknown) => (e as NodeJS.ErrnoException).code ?? "";
  const resolver = new dns.Resolver({ timeout: 4_000, tries: 2 });
  let name = host, first = "";
  for (let hop = 0; hop < 4; hop++) {
    let next: string[] = [];
    try { next = await resolver.resolveCname(name); }
    catch (e) { if (!["ENODATA", "ENOTFOUND"].includes(code(e))) return `The lookup of ${host} did not finish. Try again in a minute.`; }
    if (!next.length) break;
    name = next[0].toLowerCase().replace(/\.$/, "");
    first ||= name;
    if (name === target) return "";
  }
  if (first) return `${host} points to ${first}. It has to point to ${target}. Change the value of the CNAME record.`;
  const ips = await resolver.resolve4(host).catch(() => [] as string[]);
  return ips.length
    ? `${host} answers with an address (${ips[0]}) instead of a CNAME record. If you use Cloudflare, set the proxy to DNS only. Otherwise replace the A record with the CNAME record.`
    : `No record was found for ${host} yet. New records usually show within minutes, sometimes an hour. If you have just added it, wait a little and check again.`;
}

const PURPOSE = "report-domain";
/** The answer of /api/report-domain: only this app can make it, so it proves that the name reaches us. */
export const domainProof = (host: string, nonce: string) => sign(`${hostName(host)}.${nonce}`, PURPOSE);

async function answers(host: string): Promise<boolean> {
  const nonce = randomBytes(12).toString("hex");
  try {
    const r = await safeGetOnce(`https://${host}/api/report-domain?n=${nonce}`, { timeoutMs: 8_000, maxBytes: 2_000 });
    return r.status === 200 && verify(`${host}.${nonce}`, PURPOSE, (JSON.parse(r.body) as { proof?: string }).proof);
  } catch { return false; }
}

/** Checks the record, then https, and saves what it found. */
export async function checkDomain(userId: string): Promise<ReportDomain> {
  const d = await domainOf(userId);
  if (!d) throw new Error("Add your domain first.");
  const target = cnameTarget(), was = d.state;
  const done = async (state: ReportDomain["state"], note: string) => {
    const now: ReportDomain = { ...d, state, note, checkedAt: new Date().toISOString() };
    // removed or replaced while the check ran: leave what is there
    await db.update(t.settings).set({ value: now, updatedAt: new Date() }).where(and(eq(t.settings.key, keyOf(userId)), sql`${t.settings.value}->>'host' = ${d.host}`));
    return now;
  };
  if (!target) return done("dns", "PitchGix runs on this computer only, so no domain can point to it yet. Check again once it is online.");
  const wrong = await pointsHere(d.host, target);
  // a lookup that did not finish says nothing about a domain that worked
  if (wrong) return done(was === "live" && /did not finish/.test(wrong) ? "live" : "dns", wrong);
  if (await answers(d.host)) return done("live", "");
  if (was === "live") return done("live", "The last check got no answer over https. Links keep using the domain; it is checked again soon.");
  const host = await joinHosting(d.host);
  return done("https", host || "The record is right. The security certificate is being made, usually within a few minutes. Your links stay on the PitchGix address until then.");
}

/** Called by the cron and the worker: finishes domains that wait for their certificate, and looks at the live ones once a day. */
export async function domainTick(deadline: number): Promise<void> {
  for (const { userId, d } of await all()) {
    if (Date.now() > deadline - 12_000) return;
    const age = Date.now() - Date.parse(d.checkedAt ?? d.addedAt), young = Date.now() - Date.parse(d.addedAt) < 7 * 24 * HOUR;
    // a record that is not there yet waits for the person to press Check DNS
    if (d.state === "live" ? age > (d.note ? HOUR : 24 * HOUR) : d.state === "https" && age > (young ? HOUR / 12 : 24 * HOUR)) await checkDomain(userId).catch((e) => console.error("[report domain] check", e));
  }
}

// ---------- the hosting: Vercel only serves names that are added to the project ----------

const vercel = () => {
  const token = process.env.VERCEL_API_TOKEN, project = process.env.VERCEL_PROJECT_ID, team = process.env.VERCEL_TEAM_ID;
  return token && project ? { token, project: encodeURIComponent(project), query: team ? `?teamId=${encodeURIComponent(team)}` : "" } : null;
};
const call = (path: string, token: string, init: RequestInit) =>
  fetch(`https://api.vercel.com${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });

/** "" when it was added (or there is nothing to do), else what a person has to know. */
async function joinHosting(host: string): Promise<string> {
  const v = vercel();
  if (!v) return process.env.VERCEL ? `The record is right. One step is left for an admin: add ${host} under Domains in the PitchGix project on Vercel. The certificate follows by itself.` : "";
  try {
    const r = await call(`/v10/projects/${v.project}/domains${v.query}`, v.token, { method: "POST", body: JSON.stringify({ name: host }) });
    if (r.ok) return "";
    const e = (await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    // already in this project: added by an earlier check
    if ((await call(`/v9/projects/${v.project}/domains/${host}${v.query}`, v.token, { method: "GET" })).ok) return "";
    console.error("[report domain] hosting", host, r.status, e?.error?.code);
    return `The record is right, but the hosting did not accept ${host}${e?.error?.message ? `: ${e.error.message.slice(0, 200)}` : "."}`;
  } catch (e) { console.error("[report domain] hosting", e); return "The record is right, but the hosting did not answer. Check again in a few minutes."; }
}
/** Takes the name off the project once nobody uses it any more. */
async function leaveHosting(host: string, userId: string) {
  const v = vercel();
  if (!v || (await all()).some((x) => x.d.host === host && x.userId !== userId)) return;
  await call(`/v9/projects/${v.project}/domains/${host}${v.query}`, v.token, { method: "DELETE" }).catch((e) => console.error("[report domain] hosting", e));
}
