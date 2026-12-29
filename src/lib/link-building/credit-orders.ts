// Paying for credits with Stripe. The price of an order is read here, never taken from the page, and credits are added only
// once Stripe itself says that the order is paid, once for each order. The buyer's page asks when Stripe sends them back;
// creditsTick() asks for those who closed the page, and charges the saved card for automatic top-ups.
import "server-only";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { audit } from "@/lib/audit-log";
import { env } from "@/lib/env";
import { adminIds, notify } from "@/lib/notify";
import { formatMoney } from "@/lib/price";
import { isUuid } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { bonusOf, countOf, promoOf, quote, withPromo, type CreditUnit } from "./credit-plan";
import { CREDITS_PATH } from "./credits";
import { PayError, cardPage, chargeCard, dropMethod, getIntent, getMethod, getSession, needKey, newCustomer, payKey, payPage, type Intent } from "./stripe";
import { LinkError, adminOnly, lockCredits, today, type Actor } from "./store";

const o = t.creditOrders;
export type CreditOrder = typeof o.$inferSelect;
type Buyer = Actor & { name: string; email: string };
const subunits = (price: number) => Math.round(price * 100);
/** A bank debit can take two weeks to arrive after the buyer left Stripe's page. */
const DAYS_OPEN = 21, DAYS_CHARGING = 7, MAX_ORDERS_AN_HOUR = 30;

// ---------- The saved card ----------
const CARD_KEY = "credits:card";
type StoredCard = { customer: string; method: string; last4: string; network: string; expires: string };
async function storedCard(): Promise<StoredCard | null> {
  const row = await db.query.settings.findFirst({ where: eq(t.settings.key, CARD_KEY) });
  return (row?.value as StoredCard | undefined) ?? null;
}
export type SavedCard = Pick<StoredCard, "last4" | "network" | "expires">;
/** What the page shows of the saved card. */
export async function savedCard(): Promise<SavedCard | null> {
  const c = await storedCard();
  return c && { last4: c.last4, network: c.network, expires: c.expires };
}
/** False when a card is saved that this key cannot charge. */
export async function testCard(key: string): Promise<boolean> {
  const card = await storedCard();
  return !card || getMethod(key, card.method).then(() => true, (e) => !(e instanceof PayError && e.sure));
}
export async function removeCard(user: Actor) {
  adminOnly(user);
  const [card, key] = await Promise.all([storedCard(), payKey()]);
  if (!card) throw new LinkError("No card is saved.", 409);
  // Stripe may have dropped it already, or the key is gone: it must still leave PitchGix
  if (key) await dropMethod(key, card.method).catch(() => undefined);
  await db.delete(t.settings).where(eq(t.settings.key, CARD_KEY));
  await audit(user.id, "settings.creditsCard", { saved: false });
}

// ---------- Ordering ----------
/** Saves the order and makes its page at Stripe; gives the address of that page. `back`: the Credits page the buyer is on, with the campaign the credits are for. */
async function place(values: Omit<typeof o.$inferInsert, "status">, back: string, page: (x: { order: string; success: string; cancel: string }, row: CreditOrder) => Promise<{ id: string; url: string | null }>): Promise<string> {
  const [row] = await db.insert(o).values(values).returning(), home = `${env.appUrl.replace(/\/$/, "")}${back}`;
  try {
    const { id, url } = await page({ order: row.id, success: `${home}${back.includes("?") ? "&" : "?"}paid=${row.id}`, cancel: `${home}${row.kind === "card" ? "#payment" : back.includes("?") ? "" : "#get"}` }, row);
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
/** Starts an order for credits; gives the address of Stripe's page for it. */
export async function startOrder(user: Buyer, unit: CreditUnit, amount: number, code: string, back: string): Promise<string> {
  const key = await needKey(), { price, promo, currency, bonus } = await priceOf(unit, amount, code);
  await mayOrder(user);
  return place({ userId: user.id, kind: "buy", unit, amount, bonus, price, currency, promo: promo?.code ?? "" }, back, (x, row) =>
    payPage(key, { ...x, amount: subunits(row.price), currency, name: `${countOf(amount, unit)}${bonus ? ` and ${countOf(bonus, "audit")}` : ""}`, email: user.email }));
}
/** Starts Stripe's page that saves a card for automatic top-ups. */
export async function startCard(user: Buyer, back: string): Promise<string> {
  adminOnly(user);
  const key = await needKey(), { linkCreditPlan: { currency } } = await getSettings();
  await mayOrder(user);
  const old = await storedCard(), customer = old?.customer ?? (await newCustomer(key, user)).id;
  return place({ userId: user.id, kind: "card", unit: "link", amount: 0, price: 0, currency }, back, (x) => cardPage(key, { ...x, customer }));
}

// ---------- Paid ----------
/** Adds what was paid for. False when this order was already done. */
async function fulfil(row: CreditOrder, payment: string | null, card: StoredCard | null): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockCredits(tx);
    const [now] = await tx.update(o).set({ status: "paid", stripePayment: payment, paidAt: new Date(), error: "" }).where(and(eq(o.id, row.id), sql`${o.status} <> 'paid'`)).returning();
    if (!now) return false;
    if (card) await tx.insert(t.settings).values({ key: CARD_KEY, value: card }).onConflictDoUpdate({ target: t.settings.key, set: { value: card, updatedAt: new Date() } });
    const line = { ownerId: now.userId, userId: now.userId, ref: now.id }, price = formatMoney(now.price, now.currency);
    if (now.amount) await tx.insert(t.linkCredits).values({ ...line, unit: now.unit, amount: now.amount, ...(now.kind === "auto" ? { kind: "auto", note: `Automatic top-up for ${price}` } : { kind: "purchase", note: `Purchase for ${price}${now.promo && ` with a promo code`}` }) });
    if (now.bonus) await tx.insert(t.linkCredits).values({ ...line, unit: "audit", kind: "bonus", amount: now.bonus, note: `Bonus with ${countOf(now.amount, now.unit)}` });
    return true;
  });
}
const failed = async (row: CreditOrder, error: string) => {
  const [now] = await db.update(o).set({ status: "failed", error: error.slice(0, 300) }).where(and(eq(o.id, row.id), inArray(o.status, ["created", "charging"]))).returning({ id: o.id });
  if (now && row.kind === "auto") await notify(await adminIds(), { kind: "link_campaign", title: `The automatic top-up of ${countOf(row.amount, row.unit)} was not paid`, body: error, href: CREDITS_PATH });
};
/** What happens once an order is paid, or its card saved. `here`: the buyer is looking at the page. */
async function done(row: CreditOrder, payment: string | null, card: StoredCard | null, here: boolean) {
  if (!(await fulfil(row, payment, card))) return;
  await audit(row.userId, card ? "settings.creditsCard" : "credits.buy", card ? { saved: true } : { amount: row.amount, unit: row.unit, price: row.price, currency: row.currency, auto: row.kind === "auto" });
  if (card) return;
  const added = `${countOf(row.amount, row.unit)} added`, price = formatMoney(row.price, row.currency), admins = (await adminIds()).filter((id) => id !== row.userId);
  if (!here) await notify([row.userId], { kind: "link_campaign", title: added, body: `Your payment of ${price} arrived.`, href: CREDITS_PATH });
  await notify(admins, { kind: "link_campaign", title: added, body: `${row.kind === "auto" ? "The automatic top-up" : "A user"} paid ${price}.`, href: CREDITS_PATH });
}
/** Asks Stripe about an order, and adds the credits when it is paid. */
async function settle(key: string, row: CreditOrder, here: boolean): Promise<"paid" | "waiting"> {
  if (row.status === "paid") return "paid";
  if (row.kind === "auto") return row.stripePayment ? charged(row, await getIntent(key, row.stripePayment)) : "waiting";
  if (!row.stripeSession) return "waiting";
  const x = await getSession(key, row.stripeSession);
  await db.update(o).set({ checkedAt: new Date() }).where(eq(o.id, row.id));
  if (x.status === "expired") {
    await db.update(o).set({ status: "expired" }).where(and(eq(o.id, row.id), eq(o.status, "created")));
    return "waiting";
  }
  if (row.kind === "card") {
    const m = x.setup_intent?.payment_method, old = await storedCard();
    if (x.status !== "complete" || !x.customer || !m) return "waiting";
    await done(row, null, {
      customer: x.customer, method: m.id, last4: m.card?.last4 ?? "", network: (m.card?.brand ?? "card").replace(/^./, (c) => c.toUpperCase()),
      expires: m.card?.exp_month && m.card.exp_year ? `${String(m.card.exp_month).padStart(2, "0")}/${String(m.card.exp_year).slice(-2)}` : "",
    }, here);
    // a new card takes the place of the old one
    if (old && old.method !== m.id) await dropMethod(key, old.method).catch(() => undefined);
    return "paid";
  }
  if (x.payment_status === "paid" && x.amount_total === subunits(row.price) && x.currency?.toUpperCase() === row.currency) { await done(row, x.payment_intent, null, here); return "paid"; }
  return "waiting";
}
/** When Stripe sends the buyer back. */
export async function confirmOrder(user: Actor, id: string): Promise<{ state: "paid" | "waiting"; row: CreditOrder }> {
  const [row] = isUuid(id) ? await db.select().from(o).where(and(eq(o.id, id), eq(o.userId, user.id))) : [];
  if (!row) throw new LinkError("This payment does not exist.", 404);
  return { state: row.status === "paid" ? "paid" : await settle(await needKey(), row, true), row };
}

// ---------- In the background ----------
/** The newest automatic top-up, while it is on its way or when it failed within a day. */
export async function autoOrders(): Promise<{ open: CreditOrder | null; failed: CreditOrder | null }> {
  const [row] = await db.select().from(o).where(eq(o.kind, "auto")).orderBy(desc(o.createdAt)).limit(1);
  return {
    open: row && (row.status === "created" || row.status === "charging") ? row : null,
    failed: row?.status === "failed" && Date.now() - row.createdAt.getTime() < 86_400_000 ? row : null,
  };
}
/** What Stripe says about a charge of the saved card. */
async function charged(row: CreditOrder, x: Intent): Promise<"paid" | "waiting"> {
  await db.update(o).set({ stripePayment: x.id, checkedAt: new Date() }).where(eq(o.id, row.id));
  if (x.status === "succeeded" && x.amount_received >= subunits(row.price)) { await done(row, x.id, null, false); return "paid"; }
  // the banks of some countries are told a day before
  if (x.status !== "processing") await failed(row, x.status === "requires_action" ? "The bank wants its card holder to confirm this payment, so the saved card could not be charged by itself." : "The bank refused the payment.");
  return "waiting";
}
/** Charges the saved card for an automatic top-up that was ordered. The claim makes sure that one runner does it, and Stripe
 *  charges an order once however often it is asked, so a call without an answer is simply made again. */
export async function chargeDue(): Promise<void> {
  const [row] = await db.update(o).set({ status: "charging", checkedAt: new Date() }).where(and(eq(o.kind, "auto"), eq(o.status, "created"))).returning();
  if (!row) return;
  try {
    const key = await needKey(), card = await storedCard();
    if (!card) throw new PayError("No card is saved for it. Add one on the Credits page.", true);
    await charged(row, await chargeCard(key, { order: row.id, amount: subunits(row.price), currency: row.currency, customer: card.customer, method: card.method, name: `Automatic top-up: ${countOf(row.amount, row.unit)}` }));
  } catch (e) {
    if (e instanceof PayError && e.sure) await failed(row, e.message);
    else console.error("[credits] top-up", row.id, (e as Error).message);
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
  if (!key) return;
  await chargeDue();
  const open = await db.select().from(o).where(and(inArray(o.status, ["created", "charging"]), or(isNotNull(o.stripeSession), isNotNull(o.stripePayment)), or(isNull(o.checkedAt), sql`${o.checkedAt} < now() - (now() - ${o.createdAt}) / 5`))).orderBy(o.createdAt).limit(20);
  for (const row of open) {
    if (Date.now() > deadline) return;
    await settle(key, row, false).catch(async (e) => {
      console.error("[credits] order", row.id, (e as Error).message);
      // one that Stripe does not know must not be asked about every time, in the way of newer ones; an outage does not count
      if (e instanceof PayError && e.sure) await db.update(o).set({ checkedAt: new Date() }).where(eq(o.id, row.id));
    });
  }
  // given up only after Stripe was asked late: the money may have come while Stripe was not connected
  await db.update(o).set({ status: "expired" }).where(and(eq(o.status, "created"), sql`${o.kind} <> 'auto'`, older(`${DAYS_OPEN} days`),
    or(isNull(o.stripeSession), sql`${o.checkedAt} > ${o.createdAt} + ${`${DAYS_OPEN} days`}::interval`)));
}
