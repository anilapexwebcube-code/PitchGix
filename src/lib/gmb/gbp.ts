import "server-only";
// Business profiles: the Google accounts a user connects to manage Google Business Profiles (scope
// business.manage), the locations each account manages, the ones the user ticked, and the client invite link.
//
// Rules: refresh tokens are encrypted and never logged, put in a URL or sent to the browser. A member sees only
// their own connections and locations; an admin sees everyone's. Changes made on Google: a review reply (after the user
// pressed Post, or by the autopilot they switched on in Reviews) and a post they scheduled.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { decrypt, encrypt, randomToken, sign, verify } from "@/lib/crypto";
import { env } from "@/lib/env";
import { fromNameFor } from "@/lib/report-brand/store";
import { getSettings } from "@/lib/settings";
import { owned, type Viewer } from "@/lib/scope";
import { sendMail } from "@/lib/mail";
import { newMessageId } from "@/lib/mail/compose";
import { GoogleAuthError, googleClient, googleReady, googleRedirect, googleToken } from "@/lib/site-audit/google";
import { listingIds, listingIndex } from "./business-match";
import { GBP_SCOPE, GbpError, STARS, actionsScore, fetchDailyMetrics, gbpEnabled, getLocation, listAccounts, listLocations, listReviews, plainGbpError, replyToReview, totals, type GbpLocation, type Totals } from "./gbp-api";
import { rowOf, type ProfileRow } from "./gbp-rows";

export type { ProfileRow } from "./gbp-rows";
export type GbpConnection = typeof t.gbpConnections.$inferSelect;
export type AccountBlock = { name: string; accountName: string; error: string | null; locations: ProfileRow[] };

/** Connecting needs the workspace's Google OAuth client and Google's approval of the Business Profile APIs. */
export async function gbpStatus() {
  return { google: await googleReady(), api: gbpEnabled() };
}

// ---------- sign-in ----------

export async function gbpAuthUrl(state: string, hint?: string) {
  const c = await googleClient();
  const q = new URLSearchParams({
    client_id: c.id, redirect_uri: googleRedirect(), response_type: "code", scope: ["openid", "email", GBP_SCOPE].join(" "),
    access_type: "offline", prompt: "consent", state,
  });
  if (hint) q.set("login_hint", hint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Trades the sign-in code for a refresh token and the account's email; refuses a consent without business.manage. */
export async function exchangeGbpCode(code: string) {
  const j = await googleToken({ grant_type: "authorization_code", code, redirect_uri: googleRedirect() });
  if (!j.refresh_token) throw new Error("Google did not return a refresh token. Remove PitchGix from the Google account's third-party access, then connect again.");
  const scopes = j.scope ?? "";
  if (!scopes.split(/\s+/).includes(GBP_SCOPE)) throw new Error("Tick the Business Profile permission on Google's screen: without it there is nothing to read.");
  const me = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${j.access_token}` }, signal: AbortSignal.timeout(10_000) })
    .then((r) => r.json() as Promise<{ email?: string }>).catch(() => ({ email: "" }));
  if (!me.email) throw new Error("Could not read the Google account's email address.");
  return { email: me.email.toLowerCase(), refreshToken: j.refresh_token, scopes };
}

/** Saves (or refreshes) a connection. `invited`: the client connected it through the owner's invite link. */
export async function saveConnection(ownerId: string, a: { email: string; refreshToken: string; scopes: string }, invited: boolean) {
  const refreshEnc = encrypt(a.refreshToken);
  const [row] = await db.insert(t.gbpConnections).values({ ownerId, googleEmail: a.email, refreshEnc, scopes: a.scopes, invited })
    .onConflictDoUpdate({ target: [t.gbpConnections.ownerId, t.gbpConnections.googleEmail], set: { refreshEnc, scopes: a.scopes, lastError: null, updatedAt: new Date() } })
    .returning({ id: t.gbpConnections.id });
  tokens.delete(row.id);
  return row.id;
}

const tokens = new Map<string, { token: string; until: number }>();

/** Google no longer accepts the sign-in: the account must be connected again. */
export class ConnectionEnded extends Error {}

async function accessToken(c: GbpConnection): Promise<string> {
  const hit = tokens.get(c.id);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  try {
    const j = await googleToken({ grant_type: "refresh_token", refresh_token: decrypt(c.refreshEnc) });
    tokens.set(c.id, { token: j.access_token!, until: Date.now() + (j.expires_in ?? 3600) * 1000 });
    if (c.lastError) await db.update(t.gbpConnections).set({ lastError: null }).where(eq(t.gbpConnections.id, c.id));
    return j.access_token!;
  } catch (e) {
    const msg = e instanceof GoogleAuthError ? "Google ended this connection. Connect the account again." : (e as Error).message;
    if (e instanceof GoogleAuthError) await db.update(t.gbpConnections).set({ lastError: msg }).where(eq(t.gbpConnections.id, c.id));
    throw e instanceof GoogleAuthError ? new ConnectionEnded(msg) : new Error(msg);
  }
}

async function needsReconnect(c: GbpConnection, e: unknown) {
  if (e instanceof GbpError && e.needsReconnect) {
    tokens.delete(c.id);
    await db.update(t.gbpConnections).set({ lastError: plainGbpError(e) }).where(eq(t.gbpConnections.id, c.id));
  }
}

// ---------- connections ----------

export type ConnectionCard = { id: string; googleEmail: string; invited: boolean; lastError: string | null; createdAt: Date; added: number; ownerName: string | null; mine: boolean };

export async function listConnections(viewer: Viewer): Promise<ConnectionCard[]> {
  const rows = await db.select({
    id: t.gbpConnections.id, googleEmail: t.gbpConnections.googleEmail, invited: t.gbpConnections.invited, lastError: t.gbpConnections.lastError,
    createdAt: t.gbpConnections.createdAt, ownerId: t.gbpConnections.ownerId, ownerName: t.users.name,
    added: sql<number>`(select count(*)::int from ${t.gbpLocations} l where l.connection_id = ${t.gbpConnections.id} and l.removed_at is null and l.client_id is not null)`,
  }).from(t.gbpConnections).leftJoin(t.users, eq(t.users.id, t.gbpConnections.ownerId))
    .where(owned(viewer, t.gbpConnections.ownerId)).orderBy(t.gbpConnections.createdAt);
  return rows.map(({ ownerId, ...r }) => ({ ...r, mine: ownerId === viewer.id }));
}

export async function loadConnection(viewer: Viewer, id: string): Promise<GbpConnection | null> {
  const [c] = await db.select().from(t.gbpConnections).where(and(eq(t.gbpConnections.id, id), owned(viewer, t.gbpConnections.ownerId))).limit(1);
  return c ?? null;
}

/** Ends the connection: Google forgets the permission, the token and the ticked locations go. Businesses stay. */
export async function disconnect(c: GbpConnection) {
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: decrypt(c.refreshEnc) }), signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  tokens.delete(c.id);
  await db.delete(t.gbpConnections).where(eq(t.gbpConnections.id, c.id));
}

// ---------- locations ----------

/** Every location the connected account manages, with what is already added. */
export async function loadProfiles(c: GbpConnection): Promise<AccountBlock[]> {
  const token = await accessToken(c);
  let accounts;
  try { accounts = await listAccounts(token); } catch (e) { await needsReconnect(c, e); throw new Error(plainGbpError(e)); }
  const saved = await db.select({ location: t.gbpLocations.locationName, clientId: t.gbpLocations.clientId, removedAt: t.gbpLocations.removedAt })
    .from(t.gbpLocations).where(eq(t.gbpLocations.ownerId, c.ownerId));
  const byName = new Map(saved.map((s) => [s.location, s]));
  const out: AccountBlock[] = [];
  let total = 0;
  for (const a of accounts.slice(0, 50)) {
    if (total >= 2000) break;
    let locs: GbpLocation[] = [];
    let error: string | null = null;
    try { locs = await listLocations(token, a.name); } catch (e) { error = plainGbpError(e); }
    const rows = locs.slice(0, 2000 - total).map((l) => {
      const s = byName.get(l.name);
      return { ...rowOf(l, a.name, a.accountName), added: !!s && !s.removedAt && !!s.clientId, removed: !!s?.removedAt, businessId: s && !s.removedAt ? s.clientId : null };
    });
    total += rows.length;
    out.push({ name: a.name, accountName: a.accountName, error, locations: rows });
  }
  return out;
}

const ACCOUNT = /^accounts\/\d+$/, LOCATION = /^locations\/\d+$/;

/**
 * Adds ticked locations: each is read again from Google (nothing the browser sent is trusted), joined to the owner's
 * business with the same Place ID or Maps link, or saved as a new business.
 */
export async function addProfiles(c: GbpConnection, items: { account: string; location: string }[]) {
  const list = items.filter((x) => ACCOUNT.test(x.account) && LOCATION.test(x.location)).slice(0, 100);
  if (!list.length) throw new Error("Tick a profile to add.");
  const token = await accessToken(c);
  const existing = await db.select({ id: t.gmbClients.id, name: t.gmbClients.name, placeId: t.gmbClients.placeId, mapsUrl: t.gmbClients.mapsUrl })
    .from(t.gmbClients).where(eq(t.gmbClients.createdBy, c.ownerId)).limit(5000);
  const find = listingIndex(existing.map((x) => ({ ...x, ids: listingIds(x) })));
  const added: { location: string; businessId: string; title: string }[] = [];
  const failed: string[] = [];
  for (const it of list) {
    let loc: GbpLocation;
    try { loc = await getLocation(token, it.location); } catch (e) { await needsReconnect(c, e); failed.push(plainGbpError(e)); continue; }
    const r = rowOf(loc, it.account, "");
    const hit = find(listingIds({ name: r.title, placeId: r.placeId, mapsUrl: r.mapsUrl }));
    let businessId = hit?.id ?? null;
    if (businessId && r.placeId) await db.update(t.gmbClients).set({ placeId: r.placeId, updatedAt: new Date() }).where(and(eq(t.gmbClients.id, businessId), eq(t.gmbClients.placeId, "")));
    if (!businessId) {
      const [b] = await db.insert(t.gmbClients).values({
        name: r.title.slice(0, 200), placeId: r.placeId, mapsUrl: r.mapsUrl, website: r.website, phone: r.phone, address: r.address, city: r.city, createdBy: c.ownerId,
      }).returning({ id: t.gmbClients.id });
      businessId = b.id;
    }
    await db.insert(t.gbpLocations).values({ connectionId: c.id, ownerId: c.ownerId, accountName: it.account, locationName: it.location, clientId: businessId, placeId: r.placeId, title: r.title.slice(0, 200) })
      .onConflictDoUpdate({ target: [t.gbpLocations.ownerId, t.gbpLocations.locationName], set: { connectionId: c.id, accountName: it.account, clientId: businessId, placeId: r.placeId, title: r.title.slice(0, 200), removedAt: null } });
    added.push({ location: it.location, businessId, title: r.title });
  }
  if (!added.length) throw new Error(failed[0] ?? "Google did not return that profile.");
  return { added, failed: failed.length };
}

/** Unticks a location: it stays listed as Removed (Add back brings it back). The business and its work stay. */
export async function removeProfile(c: GbpConnection, location: string) {
  if (!LOCATION.test(location)) throw new Error("That profile is not on the list.");
  const r = await db.update(t.gbpLocations).set({ removedAt: new Date() })
    .where(and(eq(t.gbpLocations.ownerId, c.ownerId), eq(t.gbpLocations.locationName, location), isNull(t.gbpLocations.removedAt)))
    .returning({ id: t.gbpLocations.id });
  if (!r.length) throw new Error("That profile is not added.");
}

/** The Google profile a business is connected to, for the business page. */
export async function connectedProfile(clientIds: string[]) {
  if (!clientIds.length) return new Map<string, string>();
  const rows = await db.select({ clientId: t.gbpLocations.clientId, email: t.gbpConnections.googleEmail })
    .from(t.gbpLocations).innerJoin(t.gbpConnections, eq(t.gbpConnections.id, t.gbpLocations.connectionId))
    .where(and(inArray(t.gbpLocations.clientId, clientIds), isNull(t.gbpLocations.removedAt)));
  return new Map(rows.map((r) => [r.clientId!, r.email]));
}

// ---------- a business's connected profile: Google's numbers and reviews ----------

export type LinkedProfile = { connection: GbpConnection; account: string; location: string; email: string; title: string };

/** The Google profile a business is connected to, when the viewer may open the business; else null. */
export async function linkedProfile(viewer: Viewer, clientId: string): Promise<LinkedProfile | null> {
  const [r] = await db.select({ c: t.gbpConnections, account: t.gbpLocations.accountName, location: t.gbpLocations.locationName, title: t.gbpLocations.title })
    .from(t.gbpLocations).innerJoin(t.gbpConnections, eq(t.gbpConnections.id, t.gbpLocations.connectionId))
    .where(and(eq(t.gbpLocations.clientId, clientId), isNull(t.gbpLocations.removedAt), owned(viewer, t.gbpLocations.ownerId))).limit(1);
  return r ? { connection: r.c, account: r.account, location: r.location, email: r.c.googleEmail, title: r.title } : null;
}

/** The businesses (of those given) that have a connected profile the viewer may use, for the review tool's list. */
export async function linkedBusinesses(viewer: Viewer) {
  return db.select({ id: t.gmbClients.id, name: t.gmbClients.name, email: t.gbpConnections.googleEmail })
    .from(t.gbpLocations).innerJoin(t.gbpConnections, eq(t.gbpConnections.id, t.gbpLocations.connectionId))
    .innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gbpLocations.clientId))
    .where(and(isNull(t.gbpLocations.removedAt), owned(viewer, t.gbpLocations.ownerId))).orderBy(t.gmbClients.name).limit(500);
}

/** Runs a Google call for a connected profile. `parent` is "accounts/1/locations/2". Errors come back in plain words. */
export async function withProfile<T>(p: LinkedProfile, fn: (token: string, parent: string) => Promise<T>): Promise<T> {
  const token = await accessToken(p.connection);
  try { return await fn(token, `${p.account}/${p.location}`); } catch (e) { await needsReconnect(p.connection, e); throw e instanceof GbpError ? new Error(plainGbpError(e)) : e; }
}

/** Like withProfile, but Google's own error comes through: the status check has to tell "gone" from "busy". */
export async function withProfileRaw<T>(p: LinkedProfile, fn: (token: string) => Promise<T>): Promise<T> {
  const token = await accessToken(p.connection);
  try { return await fn(token); } catch (e) { await needsReconnect(p.connection, e); throw e; }
}

export type ProfileNumbers = { now: Totals; before: Totals; score: number | null; from: string; to: string };
const numbersCache = new Map<string, { at: number; v: ProfileNumbers }>();
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Views, calls, website clicks and direction requests over the last 28 days, the 28 days before, and the
 * customer-actions half of the visibility score. Kept for an hour: Google adds a day's numbers a few days late.
 */
export async function profileNumbers(p: LinkedProfile): Promise<ProfileNumbers> {
  const hit = numbersCache.get(p.location);
  if (hit && hit.at > Date.now() - 3_600_000) return hit.v;
  const token = await accessToken(p.connection);
  const day = 86_400_000, end = new Date(Date.now() - day);
  const start = new Date(end.getTime() - 55 * day), mid = new Date(end.getTime() - 27 * day);
  let rows;
  try { rows = await fetchDailyMetrics(token, p.location, start, end); } catch (e) { await needsReconnect(p.connection, e); throw new Error(plainGbpError(e)); }
  const now = totals(rows.filter((r) => r.date >= iso(mid))), before = totals(rows.filter((r) => r.date < iso(mid)));
  const v = { now, before, score: actionsScore(now), from: iso(mid), to: iso(end) };
  numbersCache.set(p.location, { at: Date.now(), v });
  return v;
}

export type ProfileReview = { name: string; author: string; stars: number; text: string; at: string; reply: { text: string; at: string } | null };

/** The newest reviews of the profile (up to 100), with the owner's reply when there is one. */
export async function profileReviews(p: LinkedProfile) {
  const token = await accessToken(p.connection);
  const parent = `${p.account}/${p.location}`;
  const reviews: ProfileReview[] = [];
  let page = "", average: number | null = null, total: number | null = null;
  try {
    for (let i = 0; i < 2; i++) {
      const r = await listReviews(token, parent, page);
      average = r.averageRating ?? average; total = r.totalReviewCount ?? total;
      for (const x of r.reviews ?? []) {
        reviews.push({
          name: x.name, author: x.reviewer?.isAnonymous ? "A Google user" : (x.reviewer?.displayName || "A Google user").slice(0, 120),
          stars: STARS[x.starRating] ?? 0, text: (x.comment ?? "").slice(0, 5000), at: x.updateTime || x.createTime,
          reply: x.reviewReply ? { text: x.reviewReply.comment.slice(0, 5000), at: x.reviewReply.updateTime } : null,
        });
      }
      if (!r.nextPageToken) break;
      page = r.nextPageToken;
    }
  } catch (e) { await needsReconnect(p.connection, e); throw new Error(plainGbpError(e)); }
  return { reviews, average, total };
}

/** Posts (or replaces) the owner's reply on Google. Only a review of this profile; only after the user pressed Post. */
export async function postReply(p: LinkedProfile, reviewName: string, text: string) {
  if (!reviewName.startsWith(`${p.account}/${p.location}/reviews/`)) throw new Error("That review is not on this profile.");
  const token = await accessToken(p.connection);
  try { return await replyToReview(token, reviewName, text); } catch (e) { await needsReconnect(p.connection, e); throw new Error(plainGbpError(e)); }
}

// ---------- client invite link ----------

const INVITE_DAYS = 30;
const DAY = 86_400_000;

function inviteToken(ownerId: string, nonce: string, expires: number) {
  const p = Buffer.from(JSON.stringify({ u: ownerId, n: nonce, e: expires })).toString("base64url");
  return `${p}.${sign(p, "gbp-invite")}`;
}

/** The owner's invite link. `fresh`: a new link, which ends the old one. A link close to its end is renewed. */
export async function inviteLink(ownerId: string, fresh = false) {
  const [row] = await db.select().from(t.gbpInvites).where(eq(t.gbpInvites.ownerId, ownerId)).limit(1);
  let nonce = row?.nonce, expiresAt = row?.expiresAt;
  if (fresh || !row || row.expiresAt.getTime() < Date.now() + DAY) {
    nonce = randomToken(12);
    expiresAt = new Date(Date.now() + INVITE_DAYS * DAY);
    await db.insert(t.gbpInvites).values({ ownerId, nonce, expiresAt })
      .onConflictDoUpdate({ target: t.gbpInvites.ownerId, set: { nonce, expiresAt, createdAt: new Date() } });
  }
  return { url: `${env.appUrl}/r/connect/${inviteToken(ownerId, nonce!, expiresAt!.getTime())}`, expiresAt: expiresAt! };
}

/** Who sent an invite link, or null when the link is wrong, made again or past its 30 days. */
export async function readInvite(token: string): Promise<{ ownerId: string; agency: string } | null> {
  const [p, s] = (token || "").split(".");
  if (!p || !s || p.length > 400 || !verify(p, "gbp-invite", s)) return null;
  let v: { u?: string; n?: string; e?: number };
  try { v = JSON.parse(Buffer.from(p, "base64url").toString("utf8")); } catch { return null; }
  if (!v.u || !v.n || !v.e || v.e < Date.now()) return null;
  const [row] = await db.select({ nonce: t.gbpInvites.nonce, expiresAt: t.gbpInvites.expiresAt, name: t.users.name })
    .from(t.gbpInvites).innerJoin(t.users, eq(t.users.id, t.gbpInvites.ownerId)).where(eq(t.gbpInvites.ownerId, v.u)).limit(1);
  if (!row || row.nonce !== v.n || row.expiresAt.getTime() < Date.now()) return null;
  const company = (await getSettings()).companyName.trim();
  return { ownerId: v.u, agency: company || row.name || "Your agency" };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** Emails the invite link from one of the owner's own mailboxes. */
export async function emailInvite(ownerId: string, mailboxId: string, to: string, note: string) {
  const [mb] = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.id, mailboxId), eq(t.mailboxes.ownerId, ownerId))).limit(1);
  if (!mb) throw new Error("Pick one of your mailboxes to send from.");
  if (mb.status === "error") throw new Error("That mailbox needs fixing first. Open Mailboxes, or pick another one.");
  const { url, expiresAt } = await inviteLink(ownerId);
  const company = (await getSettings()).companyName.trim();
  const mine = await fromNameFor(ownerId, mb.id, ""), from = mine || mb.fromName || company || mb.email;
  const who = mine || company || mb.fromName || "We";
  const until = expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const subject = `Connect your Google Business Profile to ${mine || company || mb.fromName || "us"}`;
  const lines = [
    `${who} would like to look after your Google Business Profile. Press the button, sign in with the Google account that owns the listing, and allow access.`,
    "You sign in on Google's own page, so your password is never shared. You can remove the access at any time in your Google account.",
    `The link works until ${until}.`,
  ];
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0f172a;max-width:560px">
${note ? `<p style="white-space:pre-line">${esc(note)}</p>` : ""}<p>${esc(lines[0])}</p>
<p><a href="${esc(url)}" style="display:inline-block;background:#006cd9;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Connect with Google</a></p>
<p style="color:#475569;font-size:13px">${esc(lines[1])} ${esc(lines[2])}</p>
<p style="color:#94a3b8;font-size:12px">If the button does not work, paste this into your browser: ${esc(url)}</p></div>`;
  const text = [...(note ? [note, ""] : []), lines[0], "", url, "", lines[1], lines[2], "", from].join("\n");
  await sendMail(mb, { from: { name: from, email: mb.email }, to: { email: to }, replyTo: mb.replyTo, subject, html, text, messageId: newMessageId(crypto.randomUUID(), mb.email), headers: {} });
}
