// Paying for credits and monthly packages with Stripe. The price of an order is read here, never taken from the page, and
// what was bought is given only once Stripe itself says that the order is paid, once for each order. The buyer's page asks
// when Stripe sends them back, Stripe's own messages ask at once (hook), and creditsTick() asks for the rest. That one also
// charges the saved cards: for packages that go on, and for automatic top-ups.
import "server-only";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import { audit } from "@/lib/audit-log";
import { env } from "@/lib/env";
import { adminIds, notify } from "@/lib/notify";
import { formatMoney } from "@/lib/price";
import { isUuid } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { CREDITS_PATH, GRACE_DAYS, HOUSE, LinkError, accountOf, active, applyPackage, getAccount, heldBalance, linkBalance, lockCredits, monthsLeft, orderTopUp, roll, startPackage, stopPackage, tellAccount, today, unpayPackage, usersOf, write, type Account, type Detail } from "./credit-accounts";
import { UNIT_KEYS, bonusOf, cents, countOf, holdPackage, promoOf, quote, raisePrice, withPromo, type AutoTopUp, type CreditUnit, type Held } from "./credit-plan";
import { mayPay, seesAll } from "./credits";
import { PayError, cardPage, chargeCard, closePage, dropMethod, findIntent, getDisputes, getIntent, getMethod, getSession, needKey, newCustomer, payKey, payPage, type Charge, type Intent, type Session } from "./stripe";
import { adminOnly, type Actor } from "./store";

const o = t.creditOrders, a = t.creditAccounts;
export type CreditOrder = typeof o.$inferSelect;
type Buyer = Actor & { name: string; email: string };
type Card = NonNullable<Account["card"]>;
const subunits = (price: number) => Math.round(price * 100);
/** A bank debit can take two weeks to arrive after the buyer left Stripe's page. */
const DAYS_OPEN = 21, DAYS_CHARGING = 7, MAX_ORDERS_AN_HOUR = 30;
const OPEN = ["created", "charging"] as const;

function payer(user: Actor, x: Account) {
  if (!mayPay(user, x)) throw new LinkError("Only the person who set up the payments of this team, or an admin, can change this.", 403);
}

// ---------- The saved card ----------
/** False when a card is saved that this key cannot charge. */
export async function testCard(key: string): Promise<boolean> {
  const [x] = await db.select({ card: a.card }).from(a).where(isNotNull(a.card)).orderBy(desc(a.renews)).limit(1);
  return !x?.card || getMethod(key, x.card.method).then(() => true, (e) => !(e instanceof PayError && e.sure));
}
/** After another Stripe account was connected: the customers and cards of the old one mean nothing there. Gives how many cards are gone. */
export async function forgetCards(): Promise<number> {
  return (await db.update(a).set({ card: null, customer: null, auto: sql`${a.auto} || '{"on": false}'::jsonb` }).where(isNotNull(a.card)).returning({ id: a.id })).length;
}
/** Customers without a card are simply made again. */
export const forgetCustomers = () => db.update(a).set({ customer: null }).where(isNull(a.card));
export async function removeCard(user: Actor, id: string) {
  const [x, key] = await Promise.all([getAccount(id), payKey()]);
  payer(user, x);
  if (!x.card) throw new LinkError("No card is saved.", 409);
  if (x.package && x.renews) throw new LinkError("The package is paid with this card. Cancel the package first, or replace the card.", 409);
  // Stripe may have dropped it already, or the key is gone: it must still leave PitchGix
  if (key) await dropMethod(key, x.card.method).catch(() => undefined);
  await db.update(a).set({ card: null, auto: { ...x.auto, on: false } }).where(eq(a.id, id));
  await audit(user.id, "settings.creditsCard", { saved: false });
}
/** After someone left a team or was disabled: their card pays for that team no more, and whoever is there can set up the payments anew. True when they had. */
export async function releasePayer(userId: string): Promise<boolean> {
  let left = false;
  for (const { id } of await db.select({ id: a.id }).from(a).where(eq(a.payerId, userId))) {
    if ((await usersOf(id)).includes(userId)) continue;
    const card = await db.transaction(async (tx) => {
      await lockCredits(tx);
      const x = await roll(tx, id), goesOn = !!x.package?.price && active(x);
      await tx.update(a).set({ payerId: null, card: null, customer: null, auto: { ...x.auto, on: false }, ...(x.package?.price && { renews: false, next: null }) }).where(eq(a.id, id));
      await tx.update(o).set({ status: "expired" }).where(and(eq(o.accountId, id), inArray(o.kind, ["auto", "renew"]), eq(o.status, "created")));
      if (x.card || goesOn) await tellAccount(id, "Your team needs a new card for its credits", `The person who paid for them left the team. ${goesOn ? `The ${x.package!.name} package stays until it is paid for, and ends then. Save a card on the Credits page and keep the package to go on.` : "Save a card on the Credits page for packages and automatic top-ups."}`, tx);
      return x.card;
    });
    if (card) await payKey().then((key) => key && dropMethod(key, card.method)).catch(() => undefined);
    left = true;
  }
  return left;
}
const cardOf = (m: Exclude<Intent["payment_method"], string>): Card | null => m && {
  method: m.id, last4: m.card?.last4 ?? "", network: (m.card?.brand ?? "card").replace(/^./, (c) => c.toUpperCase()),
  expires: m.card?.exp_month && m.card.exp_year ? `${String(m.card.exp_month).padStart(2, "0")}/${String(m.card.exp_year).slice(-2)}` : "",
};
/** Who pays for the account at Stripe, made once. */
async function customerOf(key: string, x: Account, user: Buyer): Promise<string> {
  if (x.customer) return x.customer;
  const { id } = await newCustomer(key, user);
  const [now] = await db.update(a).set({ customer: id }).where(and(eq(a.id, x.id), isNull(a.customer))).returning({ id: a.id });
  return now ? id : (await getAccount(x.id)).customer!;
}

// ---------- Ordering ----------
/** Saves the order and makes its page at Stripe; gives the address of that page. `back`: the page the buyer is on. */
async function place(values: Omit<typeof o.$inferInsert, "status">, back: string, page: (x: { order: string; success: string; cancel: string }, row: CreditOrder) => Promise<Session>): Promise<string> {
  const [row] = await db.insert(o).values(values).returning(), home = `${env.appUrl.replace(/\/$/, "")}${back}`;
  try {
    const { id, url } = await page({ order: row.id, success: `${home}${back.includes("?") ? "&" : "?"}paid=${row.id}`, cancel: `${home}${row.kind === "card" ? "#payment" : back.includes("?") || row.kind !== "buy" ? "" : "#get"}` }, row);
    if (!url) throw new PayError("Stripe gave no payment page. Try again in a minute.", true);
    await db.update(o).set({ stripeSession: id }).where(eq(o.id, row.id));
    return url;
  } catch (e) {
    await db.update(o).set({ status: "failed", error: (e as Error).message.slice(0, 300) }).where(eq(o.id, row.id));
    throw e;
  }
}
async function mayOrder(user: Actor) {
  const [{ n }] = await db.select({ n: count() }).from(o).where(and(eq(o.userId, user.id), gte(o.createdAt, sql`now() - interval '1 hour'`)));
  if (n >= MAX_ORDERS_AN_HOUR) throw new LinkError("Too many payments were started. Try again in an hour.", 429);
}
/** What an amount costs now, with a promo code when one is given. */
export async function priceOf(unit: CreditUnit, amount: number, code: string) {
  const { linkCreditPlan: plan, timezone } = await getSettings(), q = quote(plan, amount, unit);
  if (!q) throw new LinkError("No price is set for this amount. Ask an admin for the credits instead.", 409);
  const promo = code.trim() ? promoOf(plan, code, today(timezone)) : null;
  if (code.trim() && !promo) throw new LinkError("This promo code does not work. Check the spelling, or leave it empty.", 409);
  return { price: withPromo(q.total, promo), promo, currency: plan.currency, bonus: bonusOf(plan, amount, unit) };
}
/** Starts an order for credits of the buyer's team; gives the address of Stripe's page for it. */
export async function startOrder(user: Buyer, unit: CreditUnit, amount: number, code: string, back: string): Promise<string> {
  const key = await needKey(), accountId = await accountOf(user.id), { price, promo, currency, bonus } = await priceOf(unit, amount, code);
  await mayOrder(user);
  return place({ accountId, userId: user.id, kind: "buy", unit, amount, bonus, price, currency, promo: promo?.code ?? "" }, back, (x, row) =>
    payPage(key, { ...x, amount: subunits(row.price), currency, name: `${countOf(amount, unit)}${bonus ? ` and ${countOf(bonus, "audit")}` : ""}`, email: user.email }));
}
/** Starts Stripe's page that saves a card, for the package and the automatic top-up of the buyer's team. */
export async function startCard(user: Buyer, back: string): Promise<string> {
  const key = await needKey(), x = await getAccount(await accountOf(user.id)), { linkCreditPlan: { currency } } = await getSettings();
  payer(user, x);
  await mayOrder(user);
  const customer = await customerOf(key, x, user);
  return place({ accountId: x.id, userId: user.id, kind: "card", unit: "link", amount: 0, price: 0, currency }, back, (p) => cardPage(key, { ...p, customer }));
}

// ---------- Monthly packages ----------
export type Move = "start" | "raise" | "lower" | "keep" | "now" | "wait";
/** What picking a package would do. raise: at once, for the difference; lower: at the next payment; keep: takes back a change or a cancellation; wait: only once the current one has ended. */
export function moveTo(x: Account, held: Held): Move {
  if (!active(x) || !x.package!.price) return "start";
  if (x.package!.yearly !== held.yearly || x.package!.currency !== held.currency) return "wait";
  if (x.package!.id === held.id) return x.renews && !x.next ? "now" : "keep";
  // more expensive, but not less of anything: a team never loses credits it already paid for
  return held.price > x.package!.price && UNIT_KEYS.every((u) => held[u] >= x.package![u]) ? "raise" : "lower";
}
export const priceToRaise = (x: Account, held: Held) => raisePrice(x.package!, held, monthsLeft(x));
/** Picks a package for the buyer's team: gives Stripe's page when something is to be paid now, or what was changed. */
export async function pickPackage(user: Buyer, id: string, yearly: boolean, back: string): Promise<{ url: string } | { message: string }> {
  const x = await getAccount(await accountOf(user.id)), { linkCreditPlan: plan } = await getSettings(), held = holdPackage(plan, id, yearly), move = moveTo(x, held);
  payer(user, x);
  if (move === "now") throw new LinkError(`Your team already has the ${held.name} package.`, 409);
  if (move === "wait") throw new LinkError(`Cancel the ${x.package!.name} package first. You can switch between monthly and yearly once it has ended.`, 409);
  if (move === "lower" || move === "keep") {
    if (!x.card) throw new LinkError("Save a card first: the next payment is made with it.", 409);
    await changePackage(user, x, { next: move === "lower" ? held : null, renews: true });
    return { message: move === "lower" ? `The team moves to ${held.name} at the next payment. Until then nothing changes.` : `The ${x.package!.name} package goes on.` };
  }
  const key = await needKey(), price = move === "raise" ? priceToRaise(x, held) : held.price;
  await mayOrder(user);
  if (move === "raise" && price < 1) throw new LinkError("The difference is too small to be paid by card. Ask an admin.", 409);
  // Stripe's page stays open for an hour: the difference must still be right when it is paid
  if (move === "raise" && x.paidUntil!.getTime() - Date.now() < 65 * 60_000) throw new LinkError(`What was paid for ${x.package!.name} ends within the hour. Pick the bigger package after that.`, 409);
  await closeOpen(key, x.id);
  if (move === "start") await db.transaction(async (tx) => { await lockCredits(tx); await dropRenewal(tx, x.id); });
  const now = await getAccount(x.id);
  if (now.package?.id !== x.package?.id || now.paidUntil?.getTime() !== x.paidUntil?.getTime()) throw new LinkError("The package changed in the meantime. Reload the page.", 409);
  const customer = await customerOf(key, x, user), detail: Detail = { package: held, ...(move === "raise" && { from: x.package!.id, until: x.paidUntil!.toISOString() }) };
  return { url: await place({ accountId: x.id, userId: user.id, kind: "package", unit: "link", amount: 0, price, currency: held.currency, detail }, back, (p) =>
    payPage(key, { ...p, amount: subunits(price), currency: held.currency, customer, email: user.email, name: move === "raise" ? `${x.package!.name} to ${held.name} package` : `${held.name} package, ${yearly ? "one year" : "one month"}` })) };
}
/** Closes payment pages for a package that are still open: a team pays for one at a time. What was just paid on one is given first. */
async function closeOpen(key: string, accountId: string) {
  for (const row of await db.select().from(o).where(and(eq(o.accountId, accountId), eq(o.kind, "package"), eq(o.status, "created"), isNotNull(o.stripeSession)))) {
    const closed = await closePage(key, row.stripeSession!).then(() => true, (e) => { if (e instanceof PayError && e.sure && !e.noKey) return false; throw e; });
    if (closed) { await db.update(o).set({ status: "expired" }).where(and(eq(o.id, row.id), eq(o.status, "created"))); continue; }
    // one that Stripe does not know, from before another key was connected, cannot be paid any more
    if (!(await settle(key, row, false).catch((e) => { if (e instanceof PayError && e.sure && !e.noKey) return null; throw e; }))) { await db.update(o).set({ status: "expired" }).where(and(eq(o.id, row.id), eq(o.status, "created"))); continue; }
    const [now] = await db.select({ status: o.status }).from(o).where(eq(o.id, row.id));
    if (now?.status === "created") throw new LinkError("A payment for a package is still on its way. Try again in a few minutes.", 409);
  }
}
/** Takes back the order for the next payment, unless the card is being charged for it. The caller holds the lock. */
async function dropRenewal(tx: Executor, accountId: string) {
  const [open] = await tx.select({ status: o.status }).from(o).where(and(eq(o.accountId, accountId), eq(o.kind, "renew"), inArray(o.status, [...OPEN]))).for("update");
  if (open?.status === "charging") throw new LinkError("The next payment is being made right now. Try again in a few minutes.", 409);
  if (open) await tx.update(o).set({ status: "expired" }).where(and(eq(o.accountId, accountId), eq(o.kind, "renew"), eq(o.status, "created")));
}
async function changePackage(user: Actor, x: Account, to: { next?: Held | null; renews: boolean }) {
  await db.transaction(async (tx) => {
    await lockCredits(tx);
    const now = await roll(tx, x.id);
    if (!active(now) || now.package!.id !== x.package!.id) throw new LinkError("The package changed in the meantime. Reload the page.", 409);
    await tx.update(a).set(to).where(eq(a.id, x.id));
  });
  await audit(user.id, "credits.package", { name: to.next?.name ?? x.package!.name, renews: to.renews });
}
/** The package ends when what was paid for is over. Credits that never expire stay. */
export async function cancelPackage(user: Actor, accountId: string) {
  const x = await getAccount(accountId);
  payer(user, x);
  if (!x.package || !x.renews) throw new LinkError("No package is running that could be cancelled.", 409);
  // waiting for a payment: there is nothing paid left to use
  if (active(x)) return changePackage(user, x, { next: null, renews: false });
  await db.transaction(async (tx) => {
    await lockCredits(tx);
    await dropRenewal(tx, accountId);
    await stopPackage(tx, await roll(tx, accountId));
  });
  await audit(user.id, "credits.package", { name: x.package.name, renews: false });
}
/** An admin gives a team a package for some months, without a payment. */
export async function givePackage(user: Actor, accountId: string, id: string, months: number) {
  adminOnly(user);
  const { linkCreditPlan: plan } = await getSettings(), held = { ...holdPackage(plan, id, false), price: 0 };
  await db.transaction(async (tx) => {
    await lockCredits(tx);
    const x = await roll(tx, accountId);
    if (active(x) && x.package!.price) throw new LinkError("This team pays for a package. Add credits by hand instead, or wait until it has ended.", 409);
    await startPackage(tx, x, held, months, false, x.payerId);
  });
  await audit(user.id, "credits.package", { name: held.name, months, account: accountId });
}
export async function takePackage(user: Actor, accountId: string) {
  adminOnly(user);
  await db.transaction(async (tx) => {
    await lockCredits(tx);
    const x = await roll(tx, accountId);
    if (!x.package || x.package.price) throw new LinkError("Only a package that was given by an admin can be ended here.", 409);
    await stopPackage(tx, x);
  });
  await audit(user.id, "credits.package", { name: "", account: accountId });
}

// ---------- Automatic top-up ----------
export async function saveAuto(user: Actor, accountId: string, auto: AutoTopUp) {
  const x = await getAccount(accountId), { linkCreditPlan: plan } = await getSettings();
  payer(user, x);
  if (auto.on && !x.card) throw new LinkError("Save a card first: the automatic top-up is paid with it.", 409);
  if (auto.on && !quote(plan, auto.add)) throw new LinkError("No price is set for this amount.", 409);
  if (auto.on && auto.add < auto.below) throw new LinkError("Add at least as many credits as the line it drops below.", 400);
  if (auto.on && auto.promo && !promoOf(plan, auto.promo, today("UTC"))) throw new LinkError("This promo code does not work. Check the spelling, or leave it empty.", 409);
  await db.update(a).set({ auto }).where(eq(a.id, accountId));
  await audit(user.id, "settings.linkCredits", { auto: auto.on });
}
/** Charges the automatic top-up now when the balance is already low. False when it is not. */
export async function topUpNow(user: Actor, accountId: string): Promise<boolean> {
  const x = await getAccount(accountId);
  payer(user, x);
  if (!x.auto.on) return false;
  return db.transaction(async (tx) => {
    if (((await heldBalance(tx, accountId, "link")).left ?? 0) >= x.auto.below) return false;
    await orderTopUp(tx, x, true);
    return true;
  });
}

// ---------- Paid ----------
type Paid = { payment: string | null; card: Card | null; customer?: string | null; receipt?: string | null };
const receiptOf = (x: Charge | string | null | undefined) => (x && typeof x === "object" ? x.receipt_url : null);
/** Gives what was paid for. Null when this order was already done. `problem`: paid, but it could not be given. `old`: a card that is not needed any more. */
async function fulfil(row: CreditOrder, x: Paid): Promise<{ problem: string | null; old: Card | null } | null> {
  return db.transaction(async (tx) => {
    await lockCredits(tx);
    const [now] = await tx.update(o).set({ status: "paid", stripePayment: x.payment, paidAt: new Date(), error: "", receipt: x.receipt ?? "" }).where(and(eq(o.id, row.id), ne(o.status, "paid"))).returning();
    if (!now) return null;
    // whoever left the team while Stripe's page was open gets what they paid for to the team, but their card is not kept
    const left = !!now.userId && (!!x.card || !!now.detail) && !(await usersOf(now.accountId, tx)).includes(now.userId);
    let old: Card | null = left ? x.card : null;
    if (x.card && !left) {
      const [had] = await tx.select({ card: a.card }).from(a).where(eq(a.id, now.accountId));
      if (had?.card && had.card.method !== x.card.method) old = had.card;
      await tx.update(a).set({ card: x.card, ...(x.customer && { customer: x.customer }), payerId: sql`coalesce(${now.userId}::uuid, ${a.payerId})` }).where(eq(a.id, now.accountId));
    }
    const line = { ownerId: now.userId, userId: now.userId, ref: now.id }, price = formatMoney(now.price, now.currency);
    if (now.amount) await write(tx, now.accountId, { ...line, unit: now.unit, amount: now.amount, ...(now.kind === "auto" ? { kind: "auto", note: `Automatic top-up for ${price}` } : { kind: "purchase", note: `Purchase for ${price}${now.promo && ` with a promo code`}` }) });
    if (now.bonus) await write(tx, now.accountId, { ...line, unit: "audit", kind: "bonus", amount: now.bonus, note: `Bonus with ${countOf(now.amount, now.unit)}` });
    const r = now.detail && (await applyPackage(tx, now, now.detail, left)), problem = r && "problem" in r ? r.problem : null;
    if (r) await tx.update(o).set("problem" in r ? { error: r.problem } : { detail: { ...now.detail!, term: r.term } }).where(eq(o.id, now.id));
    return { problem, old };
  });
}
export const orderName = (row: Pick<CreditOrder, "kind" | "amount" | "unit" | "bonus" | "detail">) =>
  row.detail ? `${row.detail.package.name} package${row.detail.from ? ", difference" : row.detail.package.yearly ? ", one year" : ", one month"}` : row.kind === "card" ? "Saved card" : `${countOf(row.amount, row.unit)}${row.bonus ? ` and ${countOf(row.bonus, "audit")}` : ""}`;
const lost = (row: CreditOrder) => (row.kind === "auto" ? `The automatic top-up of ${countOf(row.amount, row.unit)} was not paid` : `The ${row.detail?.package.name} package could not be renewed`);
/** The people who look after the payments of an account: who set them up, or else its users. */
async function payersOf(accountId: string): Promise<string[]> {
  const [x] = await db.select({ payerId: a.payerId }).from(a).where(eq(a.id, accountId));
  return x?.payerId ? [x.payerId] : usersOf(accountId);
}
const failed = async (row: CreditOrder, error: string) => {
  const [now] = await db.update(o).set({ status: "failed", error: error.slice(0, 300) }).where(and(eq(o.id, row.id), inArray(o.status, [...OPEN]))).returning({ id: o.id });
  if (now && (row.kind === "auto" || row.kind === "renew")) await notify(await payersOf(row.accountId), { kind: "link_campaign", title: lost(row), body: row.kind === "renew" ? `${error} It is tried again each day for ${GRACE_DAYS} days, then the package ends. Replace the card on the Credits page.` : error, href: CREDITS_PATH });
};
/** What happens once an order is paid, or its card saved. `here`: the buyer is looking at the page. */
async function done(row: CreditOrder, x: Paid, here: boolean) {
  const r = await fulfil(row, x);
  if (!r) return;
  if (r.old) await payKey().then((key) => key && dropMethod(key, r.old!.method)).catch(() => undefined);
  if (x.card) await audit(row.userId, "settings.creditsCard", { saved: true });
  if (row.kind === "card") return;
  await audit(row.userId, "credits.buy", { amount: row.amount || undefined, unit: row.unit, package: row.detail?.package.name, price: row.price, currency: row.currency, auto: row.kind === "auto" || row.kind === "renew" });
  const price = formatMoney(row.price, row.currency), what = orderName(row), title = r.problem ? "A payment needs your attention" : row.detail ? `${row.detail.package.name} package ${row.kind === "renew" ? "renewed" : "started"}` : `${what} added`;
  const buyers = row.userId ? (here ? [] : [row.userId]) : await payersOf(row.accountId), admins = (await adminIds()).filter((id) => id !== row.userId && !buyers.includes(id));
  await notify(buyers, { kind: "link_campaign", title, body: r.problem ?? `Your payment of ${price} arrived.`, href: CREDITS_PATH });
  await notify(admins, { kind: "link_campaign", title, body: r.problem ? `${price} for ${what}. ${r.problem}` : `A team paid ${price}.`, href: CREDITS_PATH });
}
/** Asks Stripe about an order, and gives what was bought when it is paid. */
async function settle(key: string, row: CreditOrder, here: boolean): Promise<"paid" | "waiting"> {
  if (row.status === "paid") return "paid";
  if (row.kind === "auto" || row.kind === "renew") return row.stripePayment ? charged(row, await getIntent(key, row.stripePayment)) : "waiting";
  if (!row.stripeSession) return "waiting";
  const x = await getSession(key, row.stripeSession);
  await db.update(o).set({ checkedAt: new Date() }).where(eq(o.id, row.id));
  if (x.status === "expired") {
    await db.update(o).set({ status: "expired" }).where(and(eq(o.id, row.id), eq(o.status, "created")));
    return "waiting";
  }
  if (row.kind === "card") {
    const m = x.setup_intent?.payment_method;
    if (x.status !== "complete" || !x.customer || !m) return "waiting";
    await done(row, { payment: null, card: cardOf(m), customer: x.customer }, here);
    return "paid";
  }
  if (x.payment_status !== "paid" || x.amount_total !== subunits(row.price) || x.currency?.toUpperCase() !== row.currency) return "waiting";
  const i = x.payment_intent, m = i?.payment_method;
  await done(row, { payment: i?.id ?? null, card: row.kind === "package" && m && typeof m === "object" ? cardOf(m) : null, customer: x.customer, receipt: receiptOf(i?.latest_charge) }, here);
  return "paid";
}
/** When Stripe sends the buyer back. */
export async function confirmOrder(user: Actor, id: string): Promise<{ state: "paid" | "waiting"; row: CreditOrder }> {
  const [row] = isUuid(id) ? await db.select().from(o).where(and(eq(o.id, id), eq(o.userId, user.id))) : [];
  if (!row) throw new LinkError("This payment does not exist.", 404);
  if (row.status !== "paid" && (await settle(await needKey(), row, true)) !== "paid") return { state: "waiting", row };
  return { state: "paid", row: (await db.select().from(o).where(eq(o.id, id)))[0] };
}
/** What an account paid, newest first: everything for who looks after the payments, or else the viewer's own. */
export async function listOrders(user: Actor, x: Account, limit = 12): Promise<CreditOrder[]> {
  return db.select().from(o).where(and(eq(o.accountId, x.id), ne(o.kind, "card"), eq(o.status, "paid"), seesAll(user, x) ? undefined : eq(o.userId, user.id))).orderBy(desc(o.paidAt)).limit(limit);
}

// ---------- Paid back ----------
/** Takes back credits when Stripe paid the buyer back, or their bank took the money: as many as were paid back, but never more than are left. */
async function takeBack(row: CreditOrder, refunded: number): Promise<void> {
  const total = Math.min(row.price, cents(refunded));
  const r = await db.transaction(async (tx) => {
    await lockCredits(tx);
    // only what is new since the last time counts
    const [now] = await tx.update(o).set({ refunded: total }).where(and(eq(o.id, row.id), eq(o.status, "paid"), sql`${o.refunded} < ${total}`)).returning();
    if (!now) return null;
    const [before] = await tx.select({ n: sql<number>`coalesce(-sum(${t.linkCredits.amount}), 0)`.mapWith(Number), bonus: sql<number>`coalesce(-sum(${t.linkCredits.amount}) filter (where ${t.linkCredits.unit} = 'audit'), 0)`.mapWith(Number) }).from(t.linkCredits).where(and(eq(t.linkCredits.ref, row.id), eq(t.linkCredits.kind, "reversal")));
    const part = row.price ? total / row.price : 1, back = async (tx: Executor, unit: CreditUnit, bought: number, already: number) => {
      const extra = (await heldBalance(tx, row.accountId, unit)).extra, n = Math.min(Math.max(0, extra), Math.max(0, Math.round(bought * part) - already));
      if (n) await write(tx, row.accountId, { unit, kind: "reversal", amount: -n, note: `${countOf(n, unit)} taken back: the payment was refunded`, ref: row.id, ownerId: row.userId });
      return n;
    };
    let taken = 0;
    if (row.amount) taken = await back(tx, row.unit, row.amount, row.unit === "audit" ? before.n : before.n - before.bonus);
    if (row.bonus) await back(tx, "audit", row.bonus, before.bonus);
    const what = now.detail && part === 1 ? await unpayPackage(tx, row.accountId, now.detail, row.id) : null;
    // or the balance, low again, would charge the card at once
    const [off] = row.amount && row.unit === "link" ? await tx.update(a).set({ auto: sql`${a.auto} || '{"on": false}'::jsonb` }).where(and(eq(a.id, row.accountId), sql`(${a.auto}->>'on')::boolean`)).returning({ id: a.id }) : [];
    return { taken, what, off: !!off };
  });
  if (!r) return;
  const body = row.amount ? `${countOf(r.taken, row.unit)} were taken back.${r.off ? " The automatic top-up was switched off." : ""}`
    : { ended: "The package ended, and with it its credits of this month.", shorter: "The package stays, and is paid for a shorter time now.", before: `The team is back on the ${row.detail?.term?.before?.name} package.`, none: row.error ? "It had given the team nothing, so nothing was taken back." : "The team's package was not changed." }[r.what ?? "none"];
  await audit(null, "credits.refund", { price: total, currency: row.currency, order: row.id });
  await notify([...new Set([...(await payersOf(row.accountId)), ...(await adminIds())])], { kind: "link_campaign", title: `${formatMoney(total, row.currency)} was paid back for ${orderName(row)}`, body, href: CREDITS_PATH });
}
/** Gives credits again when less is paid back than before: a dispute was won, or a refund did not work. */
async function giveBack(row: CreditOrder, refunded: number): Promise<void> {
  const total = cents(refunded), l = t.linkCredits;
  const given = await db.transaction(async (tx) => {
    await lockCredits(tx);
    const [now] = await tx.update(o).set({ refunded: total }).where(and(eq(o.id, row.id), eq(o.status, "paid"), sql`${o.refunded} > ${total}`)).returning({ id: o.id });
    if (!now) return null;
    await roll(tx, row.accountId);
    const units = [...new Set<CreditUnit>([row.unit, "audit"])], out: string[] = [];
    if (row.amount) for (const unit of units) {
      const bought = (unit === row.unit ? row.amount : 0) + (unit === "audit" ? row.bonus : 0);
      const [{ n }] = await tx.select({ n: sql<number>`coalesce(-sum(${l.amount}), 0)`.mapWith(Number) }).from(l).where(and(eq(l.ref, row.id), eq(l.kind, "reversal"), eq(l.unit, unit)));
      const back = n - Math.round((bought * total) / row.price);
      if (back <= 0) continue;
      await write(tx, row.accountId, { unit, kind: "reversal", amount: back, note: `${countOf(back, unit)} given again: the payment stands after all`, ref: row.id, ownerId: row.userId });
      out.push(countOf(back, unit));
    }
    return out;
  });
  if (!given) return;
  await notify([...new Set([...(await payersOf(row.accountId)), ...(await adminIds())])], { kind: "link_campaign", title: `The payment for ${orderName(row)} stands after all`, href: CREDITS_PATH,
    body: given.length ? `Given again: ${given.join(" and ")}.` : row.detail ? "What was taken back of the package, its time or the change to a bigger one, does not come back by itself. An admin can make up for it on the Credits page." : "No credits had been taken back." });
}
/** Reads what was paid back for an order from Stripe itself. A dispute counts while the bank keeps the money. */
async function checkRefund(key: string, row: CreditOrder) {
  const charge = (await getIntent(key, row.stripePayment!)).latest_charge;
  if (!charge || typeof charge !== "object") return;
  const held = charge.disputed ? (await getDisputes(key, row.stripePayment!)).filter((x) => x.status === "lost" || x.status === "needs_response" || x.status === "under_review").reduce((n, x) => n + x.amount, 0) : 0;
  const back = (charge.amount_refunded + held) / 100;
  if (back > row.refunded) await takeBack(row, back);
  else if (cents(back) < row.refunded) await giveBack(row, back);
}

// ---------- Stripe's messages ----------
type Message = { type?: string; data?: { object?: { id?: string; payment_intent?: string | null; metadata?: Record<string, string> | null; client_reference_id?: string | null } } };
/** Acts on a message that is signed by Stripe. Only its order is taken from it: what happened is asked from Stripe again. */
export async function hook(message: Message): Promise<void> {
  const x = message.data?.object, type = message.type ?? "";
  if (!x) return;
  const intent = type.startsWith("payment_intent.") ? x.id : x.payment_intent, order = x.client_reference_id ?? x.metadata?.order;
  const [row] = await db.select().from(o).where(or(isUuid(order ?? "") ? eq(o.id, order!) : undefined, intent ? eq(o.stripePayment, intent) : undefined) ?? sql`false`).limit(1);
  if (!row) return;
  // without a key Stripe is told to send it again later
  const key = await needKey();
  if (type.startsWith("charge.")) { if (row.status === "paid" && row.stripePayment) await checkRefund(key, row); return; }
  await settle(key, !row.stripePayment && intent && row.kind !== "card" ? { ...row, stripePayment: intent } : row, false);
}

// ---------- In the background ----------
/** The newest automatic top-up, or renewal, while it is on its way or when it failed within a day. */
export async function autoOrders(accountId: string, kind: "auto" | "renew" = "auto"): Promise<{ open: CreditOrder | null; failed: CreditOrder | null }> {
  const [row] = await db.select().from(o).where(and(eq(o.accountId, accountId), eq(o.kind, kind))).orderBy(desc(o.createdAt)).limit(1);
  return {
    open: row && (row.status === "created" || row.status === "charging") ? row : null,
    failed: row?.status === "failed" && Date.now() - row.createdAt.getTime() < 86_400_000 * (kind === "renew" ? 2 : 1) ? row : null,
  };
}
/** What Stripe says about a charge of the saved card. */
async function charged(row: CreditOrder, x: Intent): Promise<"paid" | "waiting"> {
  await db.update(o).set({ stripePayment: x.id, checkedAt: new Date() }).where(eq(o.id, row.id));
  if (x.status === "succeeded" && x.amount_received >= subunits(row.price)) { await done(row, { payment: x.id, card: null, receipt: receiptOf(x.latest_charge) }, false); return "paid"; }
  // the banks of some countries are told a day before
  if (x.status !== "processing") await failed(row, x.status === "requires_action" ? "The bank wants its card holder to confirm this payment, so the saved card could not be charged by itself." : "The bank refused the payment.");
  return "waiting";
}
/** Orders the next month (or year) of packages that are paid until now. One that failed is tried again each day; roll() ends the package after GRACE_DAYS. */
async function orderRenewals(): Promise<void> {
  const due = await db.select().from(a).where(and(eq(a.renews, true), sql`${a.paidUntil} <= now()`)).limit(50);
  for (const { id } of due) await db.transaction(async (tx) => {
    await lockCredits(tx);
    const x = await roll(tx, id);
    if (!x.package || !x.renews || active(x)) return;
    const [last] = await tx.select({ rests: sql<boolean>`${o.createdAt} > now() - interval '1 day'` }).from(o).where(and(eq(o.accountId, id), eq(o.kind, "renew"), eq(o.status, "failed"))).orderBy(desc(o.createdAt)).limit(1);
    // while someone is on Stripe's page to pay for a package themselves, for an hour at most
    const paying = await tx.$count(o, and(eq(o.accountId, id), eq(o.kind, "package"), eq(o.status, "created"), sql`${o.createdAt} > now() - interval '1 hour'`));
    if (last?.rests || paying) return;
    const held = x.next ?? x.package;
    await tx.insert(o).values({ accountId: id, kind: "renew", unit: "link", amount: 0, price: held.price, currency: held.currency, detail: { package: held, until: x.paidUntil!.toISOString() } }).onConflictDoNothing();
  }).catch((e) => console.error("[credits] renewal", id, (e as Error).message));
}
/** Orders the top-ups of teams whose balance is low already: after a month ended, or when a link had to wait. */
async function orderTopUps(): Promise<void> {
  const on = await db.select({ id: a.id }).from(a).where(and(sql`(${a.auto}->>'on')::boolean`, isNotNull(a.card), or(isNotNull(a.teamId), eq(a.id, HOUSE))));
  for (const { id } of on) await db.transaction(async (tx) => {
    const { left } = await heldBalance(tx, id, "link"), x = await roll(tx, id);
    if ((left ?? 0) < x.auto.below) await orderTopUp(tx, x, false);
  }).catch((e) => console.error("[credits] top-up", id, (e as Error).message));
}
/** Whether an order for the saved card still makes sense: things may have changed since it was made. */
async function wanted(row: CreditOrder, x: Account): Promise<boolean> {
  if (row.kind === "auto") return x.auto.on && (await linkBalance(x.id)) < x.auto.below;
  return !!x.package && x.renews && !active(x) && x.paidUntil?.getTime() === Date.parse(row.detail?.until ?? "");
}
/** Charges the saved card for what was ordered. The claim makes sure that one runner does it, and Stripe charges an order
 *  once however often it is asked, so a call without an answer is simply made again. */
export async function chargeDue(deadline = Date.now() + 20_000): Promise<void> {
  while (Date.now() < deadline) {
    const [next] = await db.select({ id: o.id, asked: o.checkedAt }).from(o).where(and(inArray(o.kind, ["auto", "renew"]), eq(o.status, "created"))).orderBy(o.createdAt).limit(1);
    if (!next) return;
    const [row] = await db.update(o).set({ status: "charging", checkedAt: new Date() }).where(and(eq(o.id, next.id), eq(o.status, "created"))).returning();
    if (!row) continue;
    try {
      const key = await needKey(), before = await getAccount(row.accountId);
      // asked before without an answer: it may have been charged, also when it is not wanted any more
      const made = next.asked && before.customer ? await findIntent(key, before.customer, row.id, row.createdAt) : null;
      if (made) { await charged(row, made); continue; }
      if (row.kind === "renew") await closeOpen(key, row.accountId);
      const x = await getAccount(row.accountId), { card, customer, payerId } = x;
      if (!(await wanted(row, x))) { await db.update(o).set({ status: "expired" }).where(and(eq(o.id, row.id), eq(o.status, "charging"))); continue; }
      if (!card || !customer) throw new PayError("No card is saved for it. Add one on the Credits page.", true);
      const [who] = payerId ? await db.select({ email: t.users.email }).from(t.users).where(eq(t.users.id, payerId)) : [];
      await charged(row, await chargeCard(key, { order: row.id, amount: subunits(row.price), currency: row.currency, customer, method: card.method, name: row.detail ? orderName(row) : `Automatic top-up: ${countOf(row.amount, row.unit)}`, email: who?.email }));
    } catch (e) {
      if (e instanceof PayError && e.sure) await failed(row, e.message);
      else console.error("[credits] charge", row.id, (e as Error).message);
    }
  }
}
/** Called every few minutes (cron and worker). Newer orders are asked about more often than older ones. */
export async function creditsTick(deadline: number): Promise<void> {
  const older = (what: string) => sql`${o.createdAt} < now() - ${what}::interval`, unanswered = and(eq(o.status, "charging"), isNull(o.stripePayment));
  // Stripe remembers a call for a day: until then it is safe to make it again
  await db.update(o).set({ status: "created" }).where(and(unanswered, sql`${o.checkedAt} < now() - interval '5 minutes'`, sql`${o.createdAt} > now() - interval '20 hours'`));
  const late = await db.select().from(o).where(or(and(unanswered, older("21 hours")), and(eq(o.status, "charging"), older(`${DAYS_CHARGING} days`))));
  for (const row of late) await failed(row, "Stripe did not report whether this was paid. Look it up in your Stripe account.");
  const key = await payKey();
  if (key) { await orderRenewals(); await orderTopUps(); }
  // months that are over, so a team is told of an ended package even when nobody opens a page
  for (const { id } of await db.select({ id: a.id }).from(a).where(and(isNotNull(a.package), sql`${a.periodEnd} <= now()`)).limit(50)) await getAccount(id).catch((e) => console.error("[credits] month", id, (e as Error).message));
  if (!key) return;
  await chargeDue(Math.min(deadline, Date.now() + 20_000));
  const open = await db.select().from(o).where(and(inArray(o.status, [...OPEN]), or(isNotNull(o.stripeSession), isNotNull(o.stripePayment)), or(isNull(o.checkedAt), sql`${o.checkedAt} < now() - (now() - ${o.createdAt}) / 5`))).orderBy(o.createdAt).limit(20);
  for (const row of open) {
    if (Date.now() > deadline) return;
    await settle(key, row, false).catch(async (e) => {
      console.error("[credits] order", row.id, (e as Error).message);
      // one that Stripe does not know must not be asked about every time, in the way of newer ones; an outage does not count
      if (e instanceof PayError && e.sure) await db.update(o).set({ checkedAt: new Date() }).where(eq(o.id, row.id));
    });
  }
  // given up only after Stripe was asked late: the money may have come while Stripe was not connected
  await db.update(o).set({ status: "expired" }).where(and(eq(o.status, "created"), sql`${o.kind} not in ('auto', 'renew')`, older(`${DAYS_OPEN} days`),
    or(isNull(o.stripeSession), sql`${o.checkedAt} > ${o.createdAt} + ${`${DAYS_OPEN} days`}::interval`)));
}
