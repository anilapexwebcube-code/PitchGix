// Passwords and end dates of client links. One row in `settings` per link that has either: share:<hash of its token>.
// A link without a row opens for anyone who has it, as every link did before. The worker loads this file, so what needs a
// visitor's request (cookies, their address) is in visit.ts.
import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { decrypt, encrypt, sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { brandUseOf } from "@/lib/report-brand/store";
import { isUuid, owned, type Viewer } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { siteName } from "@/lib/gmb/rank/rules";
import { liveHostOf } from "./domain";
import { domainPath, linkEnded, linkPath, type LinkInfo, type LinkKind } from "./rules";

export type Guard = { /** bcrypt */ pass: string; /** the new password, encrypted, until it was looked at once */ once: string; ends: string | null };
const keyOf = (token: string) => `share:${sha256(token)}`;

export async function readGuard(token: string): Promise<Guard> {
  const [r] = await db.select({ v: t.settings.value }).from(t.settings).where(eq(t.settings.key, keyOf(token)));
  const v = (r?.v ?? {}) as Partial<Guard>;
  return { pass: v.pass ?? "", once: v.once ?? "", ends: v.ends ?? null };
}
/** Changes only `part`, in the database itself: a password and a last day set at the same moment both stay. */
async function write(token: string, part: Partial<Guard>) {
  const key = keyOf(token), v = t.settings.value;
  await db.insert(t.settings).values({ key, value: { pass: "", once: "", ends: null, ...part } })
    .onConflictDoUpdate({ target: t.settings.key, set: { value: sql`${v} || ${JSON.stringify(part)}::jsonb`, updatedAt: new Date() } });
  // a link with neither needs no row
  await db.delete(t.settings).where(and(eq(t.settings.key, key), sql`${v}->>'pass' = '' and ${v}->>'ends' is null`));
}
/** After a link was turned off: its password and end date go with it. */
export async function dropLink(token: string | null) {
  if (token) await db.delete(t.settings).where(eq(t.settings.key, keyOf(token)));
}

export const linkToday = async () => new Date().toLocaleDateString("en-CA", { timeZone: (await getSettings()).timezone || "UTC" });

/** The address a client gets: on the owner's report domain once that works, else on PitchGix. */
export async function linkUrl(kind: LinkKind, token: string, name: string, ownerId: string | null): Promise<string> {
  const host = ownerId && await liveHostOf(ownerId);
  return host ? `https://${host}${domainPath(kind, token, name)}` : `${env.appUrl}${linkPath(kind, token)}`;
}
export async function linkInfo(kind: LinkKind, token: string | null, name: string, ownerId: string | null): Promise<LinkInfo | null> {
  if (!token) return null;
  const [g, url, day] = await Promise.all([readGuard(token), linkUrl(kind, token, name, ownerId), linkToday()]);
  return { url, pass: !!g.pass, fresh: !!g.once, ends: g.ends, ended: linkEnded(g.ends, day) };
}

/** Easy to read out: three groups of four, without letters and digits that look alike. About 59 bits. */
const newPassword = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[crypto.randomInt(31)]).join("")).join("-");

export async function setPassword(token: string, on: boolean) {
  const plain = on ? newPassword() : "";
  await write(token, { pass: plain && await bcrypt.hash(plain, 10), once: plain && encrypt(plain) });
}
/** Right after a link was made: it gets a password when its owner asked for that on every new link. */
export async function guardNewLink(token: string, ownerId: string | null) {
  if (ownerId && (await brandUseOf(ownerId)).passwords) await setPassword(token, true);
}
/** The new password, the one time it can be read. */
export async function takePassword(token: string): Promise<string | null> {
  const g = await readGuard(token);
  if (!g.once) return null;
  // whoever clears it gets it, so two tabs never both show it
  const [mine] = await db.update(t.settings).set({ value: sql`${t.settings.value} || '{"once": ""}'::jsonb` }).where(and(eq(t.settings.key, keyOf(token)), sql`${t.settings.value}->>'once' = ${g.once}`)).returning({ key: t.settings.key });
  return mine ? decrypt(g.once) : null;
}
export async function setEnds(token: string, ends: string | null) {
  if (ends !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(ends) || Number.isNaN(Date.parse(ends)))) throw new Error("Pick a day.");
  if (linkEnded(ends, await linkToday())) throw new Error("Pick today or a later day. To end the link now, turn it off.");
  await write(token, { ends });
}

// ---------- which link a person may change ----------

const { gmbAudits: A, gmbClients: C, gmbDeepAudits: D, gridScans: G, siteRuns: R, siteProjects: P, rankTrackers: K } = t;
export type OwnLink = { token: string; name: string; ownerId: string | null };

/** The link of a report the viewer owns (an admin: any), or null when there is none. */
export async function ownLink(kind: LinkKind, id: string, v: Viewer): Promise<OwnLink | null> {
  if (!isUuid(id)) return null;
  const rows = {
    audit: () => db.select({ token: A.shareToken, name: C.name, ownerId: C.createdBy }).from(A).innerJoin(C, eq(C.id, A.clientId)).where(and(eq(A.id, id), owned(v, C.createdBy))),
    deep: () => db.select({ token: D.shareToken, name: C.name, ownerId: D.createdBy }).from(D).innerJoin(C, eq(C.id, D.clientId)).where(and(eq(D.id, id), owned(v, D.createdBy))),
    grid: () => db.select({ token: G.shareToken, config: G.config, ownerId: G.createdBy }).from(G).where(and(eq(G.id, id), owned(v, G.createdBy))).then((r) => r.map((x) => ({ ...x, name: x.config.business.name }))),
    site: () => db.select({ token: R.shareToken, domain: P.domain, s: P.settings, ownerId: P.createdBy }).from(R).innerJoin(P, eq(P.id, R.projectId)).where(and(eq(R.id, id), owned(v, P.createdBy))).then((r) => r.map((x) => ({ ...x, name: x.s.businessName || x.domain }))),
    rank: () => db.select({ token: K.shareToken, own: K.name, property: K.property, ownerId: K.ownerId }).from(K).where(and(eq(K.id, id), owned(v, K.ownerId))).then((r) => r.map((x) => ({ ...x, name: x.own || siteName(x.property) }))),
  }[kind];
  const [x] = await rows();
  return x?.token ? { token: x.token, name: x.name, ownerId: x.ownerId } : null;
}
