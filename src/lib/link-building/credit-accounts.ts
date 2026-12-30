// Whose credits: every user has their own, for links, audits and map scans. Nobody else sees or uses them, whatever team they
// are in. Two pools for each. The credits of a month (from the package, or the free ones) are used first and end with the
// month; those that were bought or added never expire.
// Months are turned when someone looks (roll), so nothing depends on a job that runs in time.
import "server-only";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import type { LinkCreditKind } from "@/db/schema";
import { adminIds, notify } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { NO_AUTO, UNIT_KEYS, UNITS, addMonths, countOf, howToGet, monthsOf, monthsSince, promoOf, quote, withPromo, type CreditUnit, type Held } from "./credit-plan";

/** The link building credits that were needed, and those that are left. */
export type Short = { needed: number; left: number };
/** Something the person can act on, with the HTTP status that fits. */
export class LinkError extends Error {
  /** `short`: set when the balance does not cover what was asked. */
  constructor(message: string, readonly status: number, readonly problems?: string[], readonly short?: Short) { super(message); this.name = "LinkError"; }
}

export const CREDITS_PATH = "/credits";
/** The workspace's own account: for the work of users who were removed. Made by migration 0040. */
export const HOUSE = "00000000-0000-4000-8000-000000000001";
/** While a package waits for its next payment its month has ended, so it gives nothing; after this many days it ends. */
export const GRACE_DAYS = 7;
const c = t.linkCredits, a = t.creditAccounts;
export type Account = typeof a.$inferSelect;
type Pool = "month" | "pack";
/** `month`: ends at the end of the month. `extra`: never ends. Null `left` = no limit (only map scans of admins and the workspace). */
export type Left = { left: number | null; month: number; extra: number };

/** Whoever changes a balance waits for the one before, until the end of the transaction. */
export const lockCredits = (tx: Executor) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('link_credits'))`);
export const today = (timezone: string) => new Date().toLocaleDateString("en-CA", { timeZone: timezone || "UTC" });

// ---------- Which account ----------
/** The account that pays for someone's work: their own, made the first time it is needed. */
export async function accountOf(userId: string | null, tx: Executor = db): Promise<string> {
  if (!userId) return HOUSE;
  const find = async () => (await tx.select({ id: a.id }).from(a).where(eq(a.userId, userId)))[0]?.id;
  const have = await find();
  if (have) return have;
  if (!(await tx.$count(t.users, eq(t.users.id, userId)))) return HOUSE;
  await tx.insert(a).values({ userId, auto: NO_AUTO }).onConflictDoNothing();
  return (await find())!;
}
/** Who is told about an account: its user while they are active; the admins for the workspace's own. */
export async function usersOf(accountId: string, tx: Executor = db): Promise<string[]> {
  if (accountId === HOUSE) return adminIds(tx);
  return (await tx.select({ id: t.users.id }).from(t.users).innerJoin(a, eq(a.userId, t.users.id)).where(and(eq(a.id, accountId), eq(t.users.active, true)))).map((u) => u.id);
}
/** An admin's account, or the workspace's own: its monthly grid credits are a setting of their own, which can be without a limit. */
export async function isStaff(accountId: string, tx: Executor = db): Promise<boolean> {
  return accountId === HOUSE || (await staffIds(tx)).includes(accountId);
}
const staffIds = async (tx: Executor) => (await tx.select({ id: a.id }).from(a).innerJoin(t.users, eq(t.users.id, a.userId)).where(eq(t.users.role, "admin"))).map((x) => x.id);
export const tellAccount = async (accountId: string, title: string, body: string, tx: Executor = db) => notify(await usersOf(accountId, tx), { kind: "link_campaign", title, body, href: CREDITS_PATH }, tx);

// ---------- Balances ----------
type Pools = Record<CreditUnit, Record<Pool, number>>;
async function pools(tx: Executor, accountId: string): Promise<Pools> {
  const out = Object.fromEntries(UNIT_KEYS.map((u) => [u, { month: 0, pack: 0 }])) as Pools;
  for (const r of await tx.select({ unit: c.unit, pool: c.pool, n: sql<number>`sum(${c.amount})`.mapWith(Number) }).from(c).where(eq(c.accountId, accountId)).groupBy(c.unit, c.pool)) out[r.unit][r.pool] = r.n;
  return out;
}
const row = async (tx: Executor, id: string): Promise<Account> => {
  const [x] = await tx.select().from(a).where(eq(a.id, id));
  if (!x) throw new LinkError("These credits no longer exist. Reload the page.", 404);
  return x;
};
/** Has a package that is paid (or was given) for now. */
export const active = (x: Pick<Account, "package" | "paidUntil">, now = new Date()) => !!x.package && !!x.paidUntil && x.paidUntil > now;

type Line = Omit<typeof c.$inferInsert, "accountId">;
export const write = (tx: Executor, accountId: string, x: Line) => tx.insert(c).values({ accountId, ...x, note: x.note.slice(0, 300) });
const grant = async (tx: Executor, accountId: string, n: Record<CreditUnit, number>, note: string) => { for (const unit of UNIT_KEYS) if (n[unit] > 0) await write(tx, accountId, { unit, pool: "month", kind: "monthly", amount: n[unit], note }); };
/** Ends the credits of the month. */
async function endMonth(tx: Executor, accountId: string) {
  const now = await pools(tx, accountId);
  for (const unit of UNIT_KEYS) if (now[unit].month > 0) await write(tx, accountId, { unit, pool: "month", kind: "expired", amount: -now[unit].month, note: "Not used within the month" });
}
/** Starts the month that runs now and gives its credits. */
async function startMonth(tx: Executor, x: Account): Promise<Account> {
  const n = monthsSince(x.anchor, new Date()), { linkCreditPlan: plan, gridMonthlyCredits } = await getSettings(tx);
  const next = { ...x, periodStart: addMonths(x.anchor, n), periodEnd: addMonths(x.anchor, n + 1) };
  await tx.update(a).set({ package: next.package, next: next.next, renews: next.renews, paidUntil: next.paidUntil, anchor: next.anchor, periodStart: next.periodStart, periodEnd: next.periodEnd }).where(eq(a.id, x.id));
  if (x.package) await grant(tx, x.id, x.package, `Monthly credits of the ${x.package.name} package`);
  else await grant(tx, x.id, { link: 0, audit: 0, grid: (await isStaff(x.id, tx)) ? gridMonthlyCredits : plan.freeGrid }, "Free grid credits of the month");
  return next;
}
const NONE = { package: null, next: null, renews: false, paidUntil: null };
/** The account as it is now: ends a month that is over and starts the next. The caller holds the lock. */
export async function roll(tx: Executor, id: string): Promise<Account> {
  const x = await row(tx, id), now = new Date();
  if (x.periodEnd > now) return x;
  await endMonth(tx, id);
  if (!x.package || active(x, now)) return startMonth(tx, x);
  // paid until now: the card is charged for the next month (credit-orders.ts)
  if (x.renews && now.getTime() < x.paidUntil!.getTime() + GRACE_DAYS * 86_400_000) return x;
  await tellAccount(id, `The ${x.package.name} package has ended`, "Credits that were bought or added stay. Pick a package on the Credits page to get monthly credits again.", tx);
  return startMonth(tx, { ...x, ...NONE });
}
export async function getAccount(id: string): Promise<Account> {
  const x = await row(db, id);
  return x.periodEnd > new Date() ? x : db.transaction(async (tx) => { await lockCredits(tx); return roll(tx, id); });
}
/** What an account has. Turns the month first when it is over. */
export async function balances(id: string): Promise<Record<CreditUnit, Left>> {
  await getAccount(id);
  return leftOf(db, id);
}
async function leftOf(tx: Executor, id: string): Promise<Record<CreditUnit, Left>> {
  const now = await pools(tx, id), free = !(await getSettings(tx)).gridMonthlyCredits && (await isStaff(id, tx));
  return Object.fromEntries(UNIT_KEYS.map((u) => [u, { left: u === "grid" && free ? null : now[u].month + now[u].pack, month: now[u].month, extra: now[u].pack }])) as Record<CreditUnit, Left>;
}
/** The same inside a transaction, which then keeps the balance from changing until it ends. */
export async function heldBalance(tx: Executor, id: string, unit: CreditUnit): Promise<Left> {
  await lockCredits(tx);
  await roll(tx, id);
  return (await leftOf(tx, id))[unit];
}
export const linkBalance = async (accountId: string) => (await balances(accountId)).link.left ?? 0;

/** Saves how many grid credits each admin, and the workspace's own account, gets a month (0 = no limit), and settles the month that runs. */
export async function saveStaffGrid(limit: number): Promise<void> {
  await db.transaction(async (tx) => {
    await lockCredits(tx);
    const staff: Account[] = [];
    for (const id of [HOUSE, ...(await staffIds(tx))]) staff.push(await roll(tx, id));
    const s = await getSettings(tx), value = { ...s, gridMonthlyCredits: limit };
    await tx.insert(t.settings).values({ key: "workspace", value }).onConflictDoUpdate({ target: t.settings.key, set: { value, updatedAt: new Date() } });
    if (s.gridMonthlyCredits === limit) return;
    for (const x of staff) {
      if (x.package) continue;
      const [{ used }] = await tx.select({ used: sql<number>`coalesce(-sum(${c.amount}) filter (where ${c.kind} in ('usage', 'refund')), 0)`.mapWith(Number) }).from(c).where(and(eq(c.accountId, x.id), eq(c.unit, "grid"), eq(c.pool, "month"), gte(c.createdAt, x.periodStart)));
      const now = (await pools(tx, x.id)).grid.month, change = Math.max(0, limit - used) - now;
      if (change) await write(tx, x.id, { unit: "grid", pool: "month", kind: change > 0 ? "monthly" : "expired", amount: change, note: "The monthly grid credits were changed" });
    }
  });
}

// ---------- Using ----------
/** Who is told that a balance is low, and when: as it drops below the line, not each time after. */
const LOW: Record<Exclude<CreditUnit, "link">, number> = { audit: 1, grid: 100 };
type Use = { unit: CreditUnit; amount: number; note: string; ownerId: string | null; userId?: string | null; campaignId?: string; ref: string;
  /** takes what there is when it is less; further use of the same `ref` is added to its line */
  running?: boolean };
/** Uses credits, those of the month first. Throws when there are too few. */
export async function spendCredits(tx: Executor, id: string, x: Use): Promise<void> {
  if (x.amount <= 0) return;
  await lockCredits(tx);
  const acc = await roll(tx, id), now = (await leftOf(tx, id))[x.unit];
  if (now.left === null) return;
  if (now.left < x.amount && !x.running) throw new LinkError(`Not enough ${UNITS[x.unit].name}s. ${x.amount.toLocaleString("en")} ${x.amount === 1 ? "is" : "are"} needed and ${now.left.toLocaleString("en")} ${now.left === 1 ? "is" : "are"} left.`, 409, undefined, { needed: x.amount, left: now.left });
  const amount = Math.min(x.amount, now.left), month = Math.min(amount, now.month);
  for (const [pool, n] of [["month", month], ["pack", amount - month]] as const) {
    if (!n) continue;
    const [line] = x.running ? await tx.update(c).set({ amount: sql`${c.amount} - ${n}` }).where(and(eq(c.accountId, id), eq(c.ref, x.ref), eq(c.unit, x.unit), eq(c.pool, pool), eq(c.kind, "usage"), gte(c.createdAt, acc.periodStart))).returning({ id: c.id }) : [];
    if (!line) await write(tx, id, { unit: x.unit, pool, kind: "usage", amount: -n, note: x.note, ref: x.ref, ownerId: x.ownerId, userId: x.userId ?? x.ownerId, campaignId: x.campaignId });
  }
  const after = now.left - amount, line = x.unit === "link" ? acc.auto.below : LOW[x.unit];
  if (x.unit === "link" && acc.auto.on && after < line) await orderTopUp(tx, acc, false);
  if (now.left >= line && after < line) {
    const { linkCreditPlan: plan, stripeKeyEnc } = await getSettings(tx);
    await tellAccount(id, after ? `Only ${countOf(after, x.unit)} left` : `No ${UNITS[x.unit].name}s are left`, `${x.unit === "link" ? "New links wait when there are none. " : ""}${howToGet(plan, x.unit, !!stripeKeyEnc, await isStaff(id, tx))}`, tx);
  }
}
/** Gives back what was used for something, to the pools it came from. False when nothing was. */
export async function returnCredits(tx: Executor, ref: string, note: string, userId: string | null): Promise<boolean> {
  await lockCredits(tx);
  const used = await tx.select({ accountId: c.accountId, unit: c.unit, pool: c.pool, ownerId: c.ownerId, campaignId: c.campaignId, n: sql<number>`-sum(${c.amount})`.mapWith(Number) })
    .from(c).where(and(eq(c.ref, ref), inArray(c.kind, ["usage", "refund"]))).groupBy(c.accountId, c.unit, c.pool, c.ownerId, c.campaignId).having(sql`sum(${c.amount}) < 0`);
  for (const id of new Set(used.map((x) => x.accountId))) await roll(tx, id);
  for (const { accountId, n, ...x } of used) await write(tx, accountId, { ...x, kind: "refund", amount: n, note, ref, userId });
  return used.length > 0;
}
/** Adds credits that never expire, or takes them away again (-). */
export async function addTo(tx: Executor, id: string, x: Line & { kind: LinkCreditKind; unit: CreditUnit }) {
  await lockCredits(tx);
  await roll(tx, id);
  const { extra } = (await leftOf(tx, id))[x.unit];
  if (extra + x.amount < 0) throw new LinkError(`Only ${countOf(extra, x.unit)} can be removed. Credits of the month end by themselves.`, 409);
  await write(tx, id, { ...x, pool: "pack" });
}

// ---------- Automatic top-up ----------
/** Orders the automatic top-up, which the saved card pays for; credit-orders.ts charges it. Not while one is on its way, and after a failed charge not for a day, or a week once three failed in a row, unless `byHand`. */
export async function orderTopUp(tx: Executor, acc: Account, byHand: boolean): Promise<void> {
  const { linkCreditPlan: plan } = await getSettings(tx), { add, promo } = acc.auto, price = quote(plan, add)?.total, o = t.creditOrders;
  if (!price || !acc.card) return;
  if (!byHand) {
    const last = await tx.select({ status: o.status, at: o.createdAt }).from(o).where(and(eq(o.accountId, acc.id), eq(o.kind, "auto"))).orderBy(desc(o.createdAt)).limit(3);
    const days = last.length === 3 && last.every((x) => x.status === "failed") ? 7 : 1;
    if (last[0]?.status === "failed" && Date.now() - last[0].at.getTime() < days * 86_400_000) return;
  }
  const code = promoOf(plan, promo, today("UTC"));
  await tx.insert(o).values({ accountId: acc.id, kind: "auto", unit: "link", amount: add, price: withPromo(price, code), currency: plan.currency, promo: code?.code ?? "" }).onConflictDoNothing();
}

// ---------- Packages ----------
/** Months paid from the running one on. */
export const monthsLeft = (x: Account) => Math.max(1, monthsSince(x.anchor, x.paidUntil!) - monthsSince(x.anchor, x.periodStart));
/** Starts a package now, in place of what there was. `months`: how long it is paid. */
export async function startPackage(tx: Executor, x: Account, held: Held, months: number, renews: boolean): Promise<Account> {
  const now = new Date();
  await endMonth(tx, x.id);
  return startMonth(tx, { ...x, package: held, next: null, renews, anchor: now, paidUntil: addMonths(now, months) });
}
/** Ends the package now, and with it the credits of the month. */
export async function stopPackage(tx: Executor, x: Account): Promise<void> {
  await endMonth(tx, x.id);
  await startMonth(tx, { ...x, ...NONE });
}
export type Detail = NonNullable<(typeof t.creditOrders.$inferSelect)["detail"]>;
type Term = NonNullable<Detail["term"]>;
const termOf = (x: Account, before?: Held): Term => ({ anchor: x.anchor.toISOString(), to: x.paidUntil!.toISOString(), before });
/** Does what was paid for. Gives the time it paid for, or why it could not, when the package changed between ordering and paying. `left`: the buyer was disabled in the meantime, so nothing goes on with their card. The caller holds the lock. */
export async function applyPackage(tx: Executor, o: { accountId: string; kind: string }, { package: held, from, until }: Detail, left = false): Promise<{ term: Term } | { problem: string }> {
  const x = await roll(tx, o.accountId), paid = active(x) && x.package!.price > 0, same = !!until && x.paidUntil?.getTime() === new Date(until).getTime();
  const longer = () => addMonths(x.anchor, monthsSince(x.anchor, x.paidUntil!) + monthsOf(held));
  if (o.kind === "renew" && x.package && same) {
    // its month ended when it was no longer paid: the next one starts where that one stopped
    return { term: termOf(await startMonth(tx, { ...x, package: held, next: null, paidUntil: longer() })) };
  }
  if (from && paid && same && x.package!.id === from) {
    await tx.update(a).set({ package: held, next: null, renews: !left }).where(eq(a.id, x.id));
    await grant(tx, x.id, { link: held.link - x.package!.link, audit: held.audit - x.package!.audit, grid: held.grid - x.package!.grid }, `More monthly credits with the ${held.name} package`);
    return { term: termOf(x, x.package!) };
  }
  // only the difference was paid: that is no whole month, or year, of the bigger one
  if (from) return { problem: "This was the difference to a bigger package, but the package it was for had ended or changed by then. Pay it back in Stripe, or add the credits by hand." };
  if (!paid) return { term: termOf(await startPackage(tx, x, held, monthsOf(held), !left)) };
  // the same package paid twice, in two tabs: it is paid for longer
  if (x.package!.id === held.id && x.package!.yearly === held.yearly) { const paidUntil = longer(); await tx.update(a).set({ paidUntil }).where(eq(a.id, x.id)); return { term: termOf({ ...x, paidUntil }) }; }
  return { problem: "This was paid, but there already was another package by then. Pay it back in Stripe, or add the credits by hand." };
}
/** Takes back what one payment gave, after it was paid back in full. Null: nothing, as the time it paid for is over, or it gave nothing. The caller holds the lock. */
export async function unpayPackage(tx: Executor, accountId: string, { package: held, term }: Detail, ref: string): Promise<"ended" | "shorter" | "before" | null> {
  const x = await roll(tx, accountId), now = new Date();
  if (!x.package || !term || x.anchor.getTime() !== Date.parse(term.anchor) || new Date(term.to) <= now) return null;
  if (term.before) {
    if (x.package.id !== held.id) return null;
    const { before } = term, left = await pools(tx, accountId);
    await tx.update(a).set({ package: before, next: x.next?.id === before.id ? null : x.next }).where(eq(a.id, accountId));
    for (const unit of UNIT_KEYS) {
      const n = Math.min(left[unit].month, held[unit] - before[unit]);
      if (n > 0) await write(tx, accountId, { unit, pool: "month", kind: "reversal", amount: -n, note: `Back to the ${before.name} package: the difference was refunded`, ref });
    }
    return "before";
  }
  const paidUntil = addMonths(x.anchor, monthsSince(x.anchor, x.paidUntil!) - monthsOf(held));
  if (paidUntil <= now) { await stopPackage(tx, x); return "ended"; }
  await tx.update(a).set({ paidUntil }).where(eq(a.id, accountId));
  return "shorter";
}

