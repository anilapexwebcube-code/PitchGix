import "server-only";
// Get reviews: a business's settings, its customers and the lists the pages show. The caller has checked with
// loadClient() that the viewer may open the business; the overview goes through byOwner().
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { randomToken } from "@/lib/crypto";
import { env } from "@/lib/env";
import { byOwner, type Owners } from "@/lib/owners";
import { startOfLocalDay } from "@/lib/schedule";
import type { Viewer } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { suppressedSet } from "@/lib/suppression";
import { generateGoogleReviewLink } from "../review-link";
import type { Client } from "../reviews/store";
import { firstEmailAt, isZone, nextMorning, reminderAt } from "./rules";
import { ASK_AGAIN_DAYS, CUSTOMERS_PAGE, LOG_SIZE, type AskStats, type CustomerInput, type CustomerItem, type CustomerSource, type Group, type GroupCounts, type NoteItem, type RequestItem } from "./types";

export type Ask = typeof t.gmbReviewAsks.$inferSelect;
export type Customer = typeof t.gmbReviewCustomers.$inferSelect;

const C = t.gmbReviewCustomers, R = t.gmbReviewRequests, A = t.gmbReviewAsks;
const base = () => env.appUrl.replace(/\/$/, "");
const iso = (d: Date | null) => d?.toISOString() ?? null;

// ---------- the business ----------

/** The link that opens Google's review box, or null when the business is not matched to its Google listing. */
export function reviewLinkOf(c: Pick<Client, "placeId" | "mapsUrl">): string | null {
  for (const v of [c.placeId, c.mapsUrl]) { if (v) { try { return generateGoogleReviewLink(v); } catch { /* no place id in it */ } } }
  return null;
}
export const pageUrlOf = (a: Pick<Ask, "pageToken">) => `${base()}/r/ask/${a.pageToken}`;
export const hookUrlOf = (a: Pick<Ask, "hookToken">) => (a.hookToken ? `${base()}/api/gmb/review-hook/${a.hookToken}` : null);

export async function loadAsk(clientId: string): Promise<Ask | null> {
  const [a] = await db.select().from(A).where(eq(A.clientId, clientId)).limit(1);
  return a ?? null;
}
/** The business's settings; made with sensible defaults the first time. */
export async function ensureAsk(clientId: string): Promise<Ask> {
  const have = await loadAsk(clientId);
  if (have) return have;
  const tz = (await getSettings()).timezone;
  await db.insert(A).values({ clientId, timezone: isZone(tz) ? tz : "UTC", pageToken: randomToken(12) }).onConflictDoNothing();
  return (await loadAsk(clientId))!;
}

/** The mailbox requests go out from: the one chosen in the settings, else the owner's only active one. */
export async function mailboxOf(a: Pick<Ask, "mailboxId">, c: Pick<Client, "createdBy">) {
  if (!c.createdBy) return null;
  const mine = await db.select().from(t.mailboxes).where(and(eq(t.mailboxes.ownerId, c.createdBy), a.mailboxId ? eq(t.mailboxes.id, a.mailboxId) : eq(t.mailboxes.status, "active"))).limit(2);
  return a.mailboxId || mine.length === 1 ? mine[0] ?? null : null;
}

/** Emails this business's customers were sent today, in the business's time zone. */
export async function askedToday(a: Pick<Ask, "clientId" | "timezone">): Promise<number> {
  return db.$count(R, and(eq(R.clientId, a.clientId), eq(R.channel, "email"), ne(R.status, "failed"), sql`${R.createdAt} >= ${startOfLocalDay(a.timezone)}`));
}

// ---------- when the next email goes out ----------

/** The time of the next automatic email to this customer, or null when there is none. */
export function nextFor(a: Ask, c: Pick<Customer, "status" | "jobDate" | "timezone" | "askedAt">, now = new Date()): Date | null {
  if (!a.enabled) return null;
  const tz = c.timezone || a.timezone;
  if (c.status === "new") return c.jobDate ? firstEmailAt(c.jobDate, a.waitDays, tz, now) : null;
  if (c.status !== "asked" || !a.reminder || !c.askedAt || c.askedAt.getTime() < now.getTime() - ASK_AGAIN_DAYS * 86_400_000) return null;
  const at = reminderAt(c.askedAt, a.reminderDays, tz), soonest = nextMorning(now, tz);
  return at > soonest ? at : soonest;
}
/** Plans every open customer again after the automation was switched or its timing changed. */
export async function replan(a: Ask): Promise<void> {
  const open = and(eq(C.clientId, a.clientId), inArray(C.status, ["new", "asked"]));
  if (!a.enabled) { await db.update(C).set({ nextAt: null }).where(open); return; }
  const rows = await db.select({ id: C.id, status: C.status, jobDate: C.jobDate, timezone: C.timezone, askedAt: C.askedAt }).from(C).where(open);
  const plans = new Map<number, { at: Date | null; ids: string[] }>(), now = new Date();
  for (const r of rows) { const at = nextFor(a, r, now), k = at?.getTime() ?? 0; if (!plans.has(k)) plans.set(k, { at, ids: [] }); plans.get(k)!.ids.push(r.id); }
  // still "new" or "asked" when written: one that was sent in the meantime keeps its own plan
  for (const { at, ids } of plans.values()) for (let i = 0; i < ids.length; i += 1000) await db.update(C).set({ nextAt: at, attempts: 0 }).where(and(inArray(C.id, ids.slice(i, i + 1000)), open));
}

// ---------- adding customers ----------

/** Which of these addresses are on the list already, and which may not be emailed at all. */
export async function knownEmails(clientId: string, emails: string[]): Promise<{ listed: string[]; blocked: string[] }> {
  if (!emails.length) return { listed: [], blocked: [] };
  const [rows, blocked] = await Promise.all([db.select({ email: C.email }).from(C).where(and(eq(C.clientId, clientId), inArray(C.email, emails))), suppressedSet(emails)]);
  return { listed: rows.map((r) => r.email), blocked: [...blocked] };
}
/** Adds customers that passed readCustomer(). Addresses already listed or on the do-not-contact list are left out. */
export async function addCustomers(a: Ask, list: (Omit<CustomerInput, "jobDate"> & { jobDate: string | null })[], source: CustomerSource): Promise<{ added: number; skipped: number }> {
  const unique = [...new Map(list.map((x) => [x.email, x])).values()];
  const blocked = await suppressedSet(unique.map((x) => x.email));
  const now = new Date();
  const rows = unique.filter((x) => !blocked.has(x.email)).map((x) => ({
    clientId: a.clientId, source, name: x.name, email: x.email, phone: x.phone, timezone: x.timezone, jobDate: x.jobDate,
    nextAt: nextFor(a, { status: "new", jobDate: x.jobDate, timezone: x.timezone, askedAt: null }, now),
  }));
  let added = 0;
  for (let i = 0; i < rows.length; i += 500) added += (await db.insert(C).values(rows.slice(i, i + 500)).onConflictDoNothing().returning({ id: C.id })).length;
  return { added, skipped: list.length - added };
}

// ---------- lists ----------

const IN_GROUP: Record<Group, SQL | undefined> = {
  all: undefined, waiting: and(eq(C.status, "new"), isNull(C.nextAt)), scheduled: and(eq(C.status, "new"), isNotNull(C.nextAt)),
  asked: inArray(C.status, ["asked", "reminded"]), reviewed: eq(C.status, "reviewed"), stopped: inArray(C.status, ["unsubscribed", "bounced"]),
};
export async function listCustomers(clientId: string, o: { group: Group; q: string; page: number }): Promise<{ rows: CustomerItem[]; total: number; counts: GroupCounts }> {
  const mine = eq(C.clientId, clientId), like = `%${o.q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = and(mine, IN_GROUP[o.group], o.q ? or(ilike(C.name, like), ilike(C.email, like), ilike(C.phone, like)) : undefined);
  const n = (g: Group) => sql<number>`(count(*) filter (where ${IN_GROUP[g]}))::int`;
  const [rows, total, [counts]] = await Promise.all([
    db.select().from(C).where(where).orderBy(desc(C.createdAt), asc(C.name)).limit(CUSTOMERS_PAGE).offset((o.page - 1) * CUSTOMERS_PAGE),
    db.$count(C, where),
    db.select({ all: sql<number>`count(*)::int`, waiting: n("waiting"), scheduled: n("scheduled"), asked: n("asked"), reviewed: n("reviewed"), stopped: n("stopped") }).from(C).where(mine),
  ]);
  return {
    total, counts, rows: rows.map((r) => ({
      id: r.id, name: r.name, email: r.email, phone: r.phone, source: r.source, status: r.status, jobDate: r.jobDate, timezone: r.timezone, nextAt: iso(r.nextAt), askedAt: iso(r.askedAt),
      remindedAt: iso(r.remindedAt), reviewer: r.reviewer, reviewedAt: iso(r.reviewedAt), error: r.error, createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function askStats(a: Pick<Ask, "clientId" | "timezone">): Promise<AskStats> {
  const [[s], today] = await Promise.all([
    db.select({
      asked: sql<number>`count(*)::int`, likely: sql<number>`count(${R.reviewedAt})::int`,
      month: sql<number>`(count(*) filter (where date_trunc('month', ${R.reviewedAt} at time zone ${a.timezone}::text) = date_trunc('month', now() at time zone ${a.timezone}::text)))::int`,
      medianHours: sql<number | null>`(percentile_cont(0.5) within group (order by extract(epoch from ${R.reviewedAt} - ${R.createdAt})) filter (where ${R.reviewedAt} is not null) / 3600)::float`,
    }).from(R).where(and(eq(R.clientId, a.clientId), eq(R.reminder, false), ne(R.status, "failed"))),
    askedToday(a),
  ]);
  return { ...s, today };
}

export async function listRequests(clientId: string): Promise<{ rows: RequestItem[]; total: number }> {
  const where = and(eq(R.clientId, clientId), eq(R.hidden, false));
  const [rows, total] = await Promise.all([db.select().from(R).where(where).orderBy(desc(R.createdAt)).limit(LOG_SIZE), db.$count(R, where)]);
  return { total, rows: rows.map((r) => ({ id: r.id, channel: r.channel, reminder: r.reminder, auto: r.auto, name: r.name, to: r.email || r.phone, status: r.status, error: r.error, at: r.createdAt.toISOString(), reviewer: r.reviewer, reviewedAt: iso(r.reviewedAt) })) };
}
export async function listNotes(clientId: string): Promise<NoteItem[]> {
  const rows = await db.select().from(t.gmbReviewNotes).where(eq(t.gmbReviewNotes.clientId, clientId)).orderBy(desc(t.gmbReviewNotes.createdAt)).limit(100);
  return rows.map((r) => ({ id: r.id, rating: r.rating, name: r.name, contact: r.contact, note: r.note, read: !!r.readAt, at: r.createdAt.toISOString() }));
}

// ---------- the overview ----------

export type AskBusiness = { id: string; name: string; address: string; ownerId: string | null; link: string | null; enabled: boolean; error: string; customers: number; asked: number; likely: number; notes: number };
/** Every business the viewer may open, with what was asked and what came back. */
export async function listAskBusinesses(viewer: Viewer, owners: Owners | null): Promise<AskBusiness[]> {
  const g = t.gmbClients, N = t.gmbReviewNotes;
  const [rows, customers, requests, notes] = await Promise.all([
    db.select({ id: g.id, name: g.name, address: g.address, placeId: g.placeId, mapsUrl: g.mapsUrl, ownerId: g.createdBy, enabled: A.enabled, error: A.lastError }).from(g).leftJoin(A, eq(A.clientId, g.id)).where(byOwner(viewer, owners, g.createdBy)).orderBy(asc(g.name)).limit(2000),
    db.select({ id: C.clientId, n: sql<number>`count(*)::int` }).from(C).innerJoin(g, eq(g.id, C.clientId)).where(byOwner(viewer, owners, g.createdBy)).groupBy(C.clientId),
    db.select({ id: R.clientId, asked: sql<number>`count(*)::int`, likely: sql<number>`count(${R.reviewedAt})::int` }).from(R).innerJoin(g, eq(g.id, R.clientId)).where(and(byOwner(viewer, owners, g.createdBy), eq(R.reminder, false), ne(R.status, "failed"))).groupBy(R.clientId),
    db.select({ id: N.clientId, n: sql<number>`count(*)::int` }).from(N).innerJoin(g, eq(g.id, N.clientId)).where(and(byOwner(viewer, owners, g.createdBy), isNull(N.readAt))).groupBy(N.clientId),
  ]);
  const cu = new Map(customers.map((x) => [x.id, x.n])), re = new Map(requests.map((x) => [x.id, x])), no = new Map(notes.map((x) => [x.id, x.n]));
  return rows.map((r) => ({
    id: r.id, name: r.name, address: r.address, ownerId: r.ownerId, link: reviewLinkOf(r), enabled: !!r.enabled, error: r.enabled ? r.error ?? "" : "",
    customers: cu.get(r.id) ?? 0, asked: re.get(r.id)?.asked ?? 0, likely: re.get(r.id)?.likely ?? 0, notes: no.get(r.id) ?? 0,
  }));
}
