// What users bought: the purchase cards on the Activity page and the page behind each card. Admins only: every function
// asks for the admin first. It only reads; paying, refunds and packages are in lib/link-building/credit-orders.ts.
import "server-only";
import { and, count, desc, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import type { CurrentUser } from "@/lib/auth";
import { HOUSE, balances, today, type Account, type Left } from "@/lib/link-building/credit-accounts";
import { orderName, type CreditOrder } from "@/lib/link-building/credit-orders";
import type { CreditUnit } from "@/lib/link-building/credit-plan";
import { REMOVED_USER } from "@/lib/owners";
import { formatMoney } from "@/lib/price";
import { isUuid } from "@/lib/scope";
import { daysOf, type PayStatus, type PurchaseFilter } from "./filter";

type Admin = Pick<CurrentUser, "role">;
const adminOnly = (viewer: Admin) => { if (viewer.role !== "admin") throw new Error("Only an admin can do this."); };
const o = t.creditOrders, a = t.creditAccounts, u = t.users, log = t.auditLog;
const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

/** Who bought it: who paid, or the owner of the credits when their saved card was charged by itself. */
const buyerId = sql<string | null>`coalesce(${o.userId}, ${a.userId})`;
/** When it was paid, or else started. */
const at = sql<Date>`coalesce(${o.paidAt}, ${o.createdAt})`.mapWith(o.createdAt);
/** Saving a card is no purchase. */
const bought = ne(o.kind, "card");
const packageName = sql<string>`${o.detail}->'package'->>'name'`;
/** What was bought, in the words the cards use. */
const product = sql`CASE WHEN ${o.detail} IS NOT NULL THEN ${packageName} || ' package' ELSE ${o.amount} || ' ' || CASE ${o.unit} WHEN 'link' THEN 'link building' WHEN 'audit' THEN 'audit' ELSE 'grid' END || ' credits' END`;

const PAID: Record<PayStatus, SQL> = {
  paid: sql`${o.status} = 'paid' AND ${o.refunded} <= 0`, part: sql`${o.status} = 'paid' AND ${o.refunded} > 0 AND ${o.refunded} < ${o.price}`,
  refunded: sql`${o.status} = 'paid' AND ${o.refunded} > 0 AND ${o.refunded} >= ${o.price}`, pending: sql`${o.status} IN ('created', 'charging')`, failed: sql`${o.status} = 'failed'`, expired: sql`${o.status} = 'expired'`,
};

function matching(f: PurchaseFilter, tz: string): SQL | undefined {
  const { from, to } = daysOf(f, today(tz));
  return and(bought,
    f.q ? or(sql`${u.name} ILIKE ${like(f.q)}`, sql`${u.email} ILIKE ${like(f.q)}`, sql`${product} ILIKE ${like(f.q)}`, eq(o.stripePayment, f.q), sql`${o.promo} ILIKE ${like(f.q)}`) : undefined,
    f.buyer ? sql`${buyerId} = ${f.buyer}` : undefined,
    f.product === "package" ? sql`${o.detail} IS NOT NULL` : f.product.startsWith("package:") ? sql`${packageName} = ${f.product.slice(8)}` : f.product ? and(isNull(o.detail), eq(o.unit, f.product as CreditUnit)) : undefined,
    f.pay ? PAID[f.pay] : undefined,
    from ? sql`${at} >= (${from}::date::timestamp AT TIME ZONE ${tz})` : undefined,
    to ? sql`${at} < ((${to}::date + 1)::timestamp AT TIME ZONE ${tz})` : undefined,
  );
}

const nameOf = (x: { name: string | null; accountId: string }) => x.name ?? (x.accountId === HOUSE ? "Workspace" : REMOVED_USER);

export const PURCHASES_PAGE = 6;
export type Money = { currency: string; paid: number; refunded: number };

/** One page of purchases, newest first, and the numbers of everything that matches. */
export async function listPurchases(viewer: Admin, f: PurchaseFilter, tz: string) {
  adminOnly(viewer);
  const where = matching(f, tz);
  const [sums, [all]] = await Promise.all([
    db.select({
      currency: sql<string>`${o.currency}`.as("cur"), paid: sql<number>`coalesce(sum(${o.price} - ${o.refunded}) FILTER (WHERE ${o.status} = 'paid'), 0)`.mapWith(Number).as("paid"),
      refunded: sql<number>`coalesce(sum(${o.refunded}) FILTER (WHERE ${o.status} = 'paid'), 0)`.mapWith(Number).as("back"),
    }).from(o).innerJoin(a, eq(a.id, o.accountId)).leftJoin(u, sql`${u.id} = ${buyerId}`).where(where).groupBy(o.currency).orderBy(sql`2 DESC`),
    db.select({
      n: sql<number>`count(*)::int`.as("n"), done: sql<number>`(count(*) FILTER (WHERE ${o.status} = 'paid'))::int`.as("done"), refunds: sql<number>`(count(*) FILTER (WHERE ${o.status} = 'paid' AND ${o.refunded} > 0))::int`.as("refunds"),
      pending: sql<number>`(count(*) FILTER (WHERE ${PAID.pending}))::int`.as("pending"), failed: sql<number>`(count(*) FILTER (WHERE ${o.status} = 'failed'))::int`.as("failed"),
      buyers: sql<number>`(count(DISTINCT coalesce(${buyerId}, ${o.accountId})) FILTER (WHERE ${o.status} = 'paid'))::int`.as("buyers"),
    }).from(o).innerJoin(a, eq(a.id, o.accountId)).leftJoin(u, sql`${u.id} = ${buyerId}`).where(where),
  ]);
  const page = Math.min(f.page, Math.max(1, Math.ceil(all.n / PURCHASES_PAGE)));
  const rows = await db.select({ order: o, at, buyer: buyerId, name: u.name, email: u.email }).from(o).innerJoin(a, eq(a.id, o.accountId)).leftJoin(u, sql`${u.id} = ${buyerId}`)
    .where(where).orderBy(desc(at), desc(o.id)).limit(PURCHASES_PAGE).offset((page - 1) * PURCHASES_PAGE);
  return {
    ...all, page, money: sums as Money[],
    rows: rows.map((r) => ({ order: r.order, at: r.at, email: r.email ?? "", name: nameOf({ name: r.name, accountId: r.order.accountId }), product: orderName(r.order) })),
  };
}

/** What the filters offer: the users who bought something, and the packages that were bought. */
export async function purchaseChoices(viewer: Admin) {
  adminOnly(viewer);
  const [buyers, packages] = await Promise.all([
    db.selectDistinct({ id: u.id, name: u.name, email: u.email }).from(o).innerJoin(a, eq(a.id, o.accountId)).innerJoin(u, sql`${u.id} = ${buyerId}`).where(bought).orderBy(u.name, u.id).limit(500),
    db.selectDistinct({ name: packageName }).from(o).where(and(bought, sql`${packageName} <> ''`)).orderBy(packageName).limit(100),
  ]);
  return { buyers, packages: packages.map((x) => x.name) };
}

/** Those of these users who bought something. */
export async function whoBought(viewer: Admin, users: string[]): Promise<Set<string>> {
  adminOnly(viewer);
  if (!users.length) return new Set();
  const rows = await db.selectDistinct({ id: u.id }).from(o).innerJoin(a, eq(a.id, o.accountId)).innerJoin(u, sql`${u.id} = ${buyerId}`).where(and(bought, inArray(u.id, users)));
  return new Set(rows.map((x) => x.id));
}

export const HISTORY_PAGE = 10;
export type PayEvent = { key: string; at: Date; what: "paid" | "pending" | "failed" | "expired" | "refund" | "card" | "card_off" | "package"; title: string; note: string; href: string | null };

/** One purchase, and everything about the user who made it. Null when there is no such purchase. */
export async function purchaseDetail(viewer: Admin, id: string, wantedPage: number) {
  adminOnly(viewer);
  if (!isUuid(id)) return null;
  const [found] = await db.select({ order: o, at, buyer: buyerId, name: u.name }).from(o).innerJoin(a, eq(a.id, o.accountId)).leftJoin(u, sql`${u.id} = ${buyerId}`).where(and(eq(o.id, id), bought)).limit(1);
  if (!found) return null;
  const { order, buyer } = found;
  // a removed user has no id any more: what is left of them is what was bought for the same account
  const theirs = buyer ? sql`${buyerId} = ${buyer}` : and(sql`${buyerId} IS NULL`, eq(o.accountId, order.accountId));
  const [account] = await db.select().from(a).where(buyer ? eq(a.userId, buyer) : eq(a.id, order.accountId)).limit(1) as (Account | undefined)[];
  const [[all], money, given, latest, left] = await Promise.all([
    db.select({ n: count(), done: sql<number>`(count(*) FILTER (WHERE ${o.status} = 'paid'))::int`, first: sql<Date | null>`min(${o.paidAt})`.mapWith(o.createdAt), last: sql<Date | null>`max(${o.paidAt})`.mapWith(o.createdAt) }).from(o).innerJoin(a, eq(a.id, o.accountId)).where(and(bought, theirs)),
    db.select({ currency: o.currency, paid: sql<number>`sum(${o.price} - ${o.refunded})`.mapWith(Number), refunded: sql<number>`sum(${o.refunded})`.mapWith(Number) }).from(o).innerJoin(a, eq(a.id, o.accountId)).where(and(bought, theirs, eq(o.status, "paid"))).groupBy(o.currency).orderBy(sql`2 DESC`),
    db.select().from(t.linkCredits).where(eq(t.linkCredits.ref, id)).orderBy(t.linkCredits.id).limit(20),
    db.select({ order: o, at }).from(o).innerJoin(a, eq(a.id, o.accountId)).where(theirs).orderBy(desc(at), desc(o.id)).limit(EVENTS),
    account ? balances(account.id) : null,
  ]);
  const page = Math.min(Math.max(1, wantedPage), Math.max(1, Math.ceil(all.n / HISTORY_PAGE)));
  const [history, events] = await Promise.all([
    db.select({ order: o, at }).from(o).innerJoin(a, eq(a.id, o.accountId)).where(and(bought, theirs)).orderBy(desc(at), desc(o.id)).limit(HISTORY_PAGE).offset((page - 1) * HISTORY_PAGE),
    paymentEvents(latest, buyer, account?.id ?? null),
  ]);
  return { order, at: found.at, buyer, name: nameOf({ name: found.name, accountId: order.accountId }), account: account ?? null, left: left as Record<CreditUnit, Left> | null, given, all, money: money as Money[], history, page, events };
}

const EVENTS = 15;
/** What happened with the user's payments, newest first: from their orders, and from the audit log for what an order does not say (refunds, a removed card, package changes). */
async function paymentEvents(orders: { order: CreditOrder; at: Date }[], buyer: string | null, accountId: string | null): Promise<PayEvent[]> {
  const ids = orders.map((x) => x.order.id), names = new Map(orders.map((x) => [x.order.id, orderName(x.order)]));
  const notes = await db.select().from(log).where(or(
    ids.length ? and(eq(log.action, "credits.refund"), inArray(sql`${log.details}->>'order'`, ids)) : undefined,
    buyer ? and(eq(log.userId, buyer), eq(log.action, "settings.creditsCard"), sql`${log.details}->>'saved' = 'false'`) : undefined,
    buyer ? and(eq(log.userId, buyer), eq(log.action, "credits.package"), sql`${log.details}->>'account' IS NULL`) : undefined,
    accountId ? and(eq(log.action, "credits.package"), sql`${log.details}->>'account' = ${accountId}`) : undefined,
    sql`false`,
  )).orderBy(desc(log.id)).limit(EVENTS);
  const paid = orders.map(({ order: x, at }): PayEvent => {
    const base = { key: x.id, at, href: x.kind === "card" ? null : `/activity/purchases/${x.id}` }, cost = formatMoney(x.price, x.currency), what = orderName(x), self = x.kind === "auto" || x.kind === "renew";
    if (x.kind === "card") return { ...base, what: x.status === "paid" ? "card" : x.status === "failed" ? "failed" : x.status === "expired" ? "expired" : "pending", title: x.status === "paid" ? "Saved a card" : "Started to save a card", note: x.error };
    if (x.status === "paid") return { ...base, what: "paid", title: `Paid ${cost}`, note: `${what}${x.kind === "auto" ? ", automatic top-up" : x.kind === "renew" ? ", renewed" : ""}` };
    if (x.status === "failed") return { ...base, what: "failed", title: `Payment of ${cost} failed`, note: x.error || what };
    if (x.status === "expired") return { ...base, what: "expired", title: `Payment of ${cost} was not made`, note: what };
    return { ...base, what: "pending", title: `Payment of ${cost} is waiting`, note: `${what}${self ? ", from the saved card" : ""}` };
  });
  const said = notes.map((x): PayEvent => {
    const d = (x.details ?? {}) as Record<string, unknown>, base = { key: `log-${x.id}`, at: x.createdAt, href: null };
    if (x.action === "credits.refund") return { ...base, what: "refund", title: `${formatMoney(Number(d.price), String(d.currency))} paid back`, note: names.get(String(d.order)) ?? "", href: `/activity/purchases/${String(d.order)}` };
    if (x.action === "settings.creditsCard") return { ...base, what: "card_off", title: "Removed the saved card", note: "" };
    const name = typeof d.name === "string" ? d.name : "";
    return { ...base, what: "package", title: !name ? "The given package was ended by an admin" : typeof d.months === "number" ? `Got the ${name} package from an admin` : d.renews === false ? `Cancelled the ${name} package` : `Chose the ${name} package`, note: typeof d.months === "number" ? `For ${d.months} ${d.months === 1 ? "month" : "months"}, without a payment` : "" };
  });
  return [...paid, ...said].sort((x, y) => y.at.getTime() - x.at.getTime()).slice(0, EVENTS);
}
