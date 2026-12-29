"use server";
// The forms of the Credits page. Users buy or ask for credits; admins answer, add and remove them, and set packs, prices, promo codes,
// payments and the automatic top-up.
import { audit, requireAnyTool, requireTool, requireUser } from "@/lib/auth";
import { bool, run, str } from "@/lib/action";
import { encrypt } from "@/lib/crypto";
import { CREDIT_TOOLS, MAX_NOTE, MAX_ORDER, UNIT_KEYS, countOf, orderAmount, promoOf, quote, readAuto, readOffer, readPromos, readUnit, unitsFor, type CreditPlan, type CreditUnit } from "@/lib/link-building/credit-plan";
import { autoOrders, chargeDue, confirmOrder, priceOf, removeCard, savedCard, startCard, startOrder, testCard } from "@/lib/link-building/credit-orders";
import { CREDITS_PATH, answerAsk, askCredits, cancelAsk, topBalances, type Balances } from "@/lib/link-building/credits";
import { checkKey } from "@/lib/link-building/stripe";
import { addCredits, creditBalance, today, topUpNow } from "@/lib/link-building/store";
import { MODULES } from "@/lib/link-building/strategy-data";
import { isUuid } from "@/lib/scope";
import { getSettings, saveSettings } from "@/lib/settings";
import type { ActionResult } from "@/components/forms";

const n = (x: number) => `${x.toLocaleString("en")} credit${x === 1 ? "" : "s"}`;
async function admin() {
  const u = await requireTool("link_building");
  if (u.role !== "admin") throw new Error("Only an admin can do this.");
  return u;
}
/** Each kind of credit is for who has a tool that uses it. */
function mayUse(u: { tools: readonly string[] }, unit: CreditUnit) {
  if (!unitsFor(u.tools).includes(unit)) throw new Error("You do not have the tool that uses these credits.");
}
const noteOf = (f: FormData) => {
  const note = str(f, "note");
  if (note.length > MAX_NOTE) throw new Error(`Keep the note within ${MAX_NOTE} characters.`);
  return note;
};

/** The newest balances for the credits button in the top bar. */
export async function loadBalances(): Promise<Balances | null> {
  return topBalances(await requireUser({ allowNo2fa: true }));
}

export async function requestCredits(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  return run(async () => {
    const unit = readUnit(str(f, "unit")), amount = orderAmount(str(f, "amount"), unit);
    mayUse(u, unit);
    await askCredits(u, amount, noteOf(f), unit);
    return `Your request for ${countOf(amount, unit)} was sent to the admins.`;
  });
}
export async function cancelRequest(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  return run(async () => { await cancelAsk(u, str(f, "id")); return "Request cancelled."; });
}
export async function approveRequest(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => { const a = await answerAsk(await admin(), str(f, "id"), true); return `${countOf(a.amount, a.unit)} added to the team's balance.`; });
}
export async function declineRequest(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => { await answerAsk(await admin(), str(f, "id"), false, noteOf(f)); return "Request declined."; });
}

/** Adds credits, or removes them when the form says so. */
export async function changeCredits(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), unit = readUnit(str(f, "unit")), remove = str(f, "how") === "remove";
    // any number can be taken away again, also one that is not sold
    const amount = remove ? Number(str(f, "amount") || NaN) : orderAmount(str(f, "amount"), unit);
    if (!Number.isInteger(amount) || amount < 1) throw new Error("Credits: use a whole number above 0.");
    const left = await addCredits(u, remove ? -amount : amount, noteOf(f), unit);
    return `${countOf(amount, unit)} ${remove ? "removed" : "added"}. The team now has ${left.toLocaleString("en")}.`;
  });
}
/** Why the saved card cannot pay for the automatic top-up, or null. */
function chargeProblem(plan: CreditPlan, card: boolean, timezone: string): string | null {
  if (!card) return "Add a card first, then switch the automatic top-up on.";
  if (!quote(plan, plan.auto.add)) return "No price is set for this many credits. Set volume prices first.";
  return plan.auto.promo && !promoOf(plan, plan.auto.promo, today(timezone)) ? "This promo code does not work. Check the spelling, or leave it empty." : null;
}
export async function saveAutoTopUp(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), auto = readAuto({ on: bool(f, "on"), below: str(f, "below"), add: str(f, "add"), charge: str(f, "how") === "card", promo: str(f, "promo") });
    const s = await getSettings(), plan = { ...s.linkCreditPlan, auto }, problem = auto.charge && auto.on ? chargeProblem(plan, !!(await savedCard()), s.timezone) : null;
    if (problem) throw new Error(problem);
    await saveSettings({ linkCreditPlan: plan });
    await audit(u.id, "settings.linkCredits", { auto });
    return auto.on ? `Saved. ${n(auto.add)} are ${auto.charge ? "bought with the saved card" : "added"} when a campaign leaves fewer than ${auto.below.toLocaleString("en")}.` : "Saved. The automatic top-up is off.";
  });
}
/** What one link of each kind costs. The monthly limits of links stay as they are (Settings). */
export async function saveLinkCosts(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), { linkRates: now } = await getSettings();
    const of = (kind: keyof typeof now) => {
      const credits = Number(str(f, kind) || NaN);
      if (!Number.isInteger(credits) || credits < 0 || credits > MAX_ORDER) throw new Error(`${MODULES[kind].label}: use a whole number from 0 to ${MAX_ORDER.toLocaleString("en")}.`);
      return { ...now[kind], credits };
    };
    const linkRates = { citation: of("citation"), niche: of("niche"), city: of("city") };
    await saveSettings({ linkRates });
    await audit(u.id, "settings.linkBuilding", { linkRates });
    return "Saved. Drafts and new campaigns use the new costs.";
  });
}
export async function runTopUp(): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), { added, balance } = await topUpNow(u);
    if (added) return `${n(added)} added. The team now has ${n(balance)}.`;
    const { auto } = (await getSettings()).linkCreditPlan;
    if (!auto.on || !auto.charge || balance >= auto.below) throw new Error("Nothing was added: the automatic top-up is off, or the balance is not low any more.");
    await chargeDue();
    const left = await creditBalance(), { failed } = left > balance ? { failed: null } : await autoOrders();
    if (failed) throw new Error(`The card was not charged: ${failed.error}`);
    return left > balance ? `The saved card paid for ${n(left - balance)}. The team now has ${n(left)}.` : "The credits are added as soon as the bank confirms the payment.";
  });
}
export async function saveOffer(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), all = (k: string) => f.getAll(k).map(String), { linkCreditPlan: now } = await getSettings();
    const [link, auditOffer, grid] = UNIT_KEYS.map((unit) => {
      const prices = all(`${unit}PackPrice`), costs = all(`${unit}TierPrice`), bonus = all(`${unit}PackBonus`);
      try {
        return readOffer({
          currency: str(f, "currency"), popular: Number(str(f, `${unit}Popular`) || -1),
          packs: all(`${unit}PackCredits`).map((credits, i) => ({ credits, price: prices[i] ?? "", bonus: bonus[i] })), tiers: all(`${unit}TierFrom`).map((from, i) => ({ from, price: costs[i] ?? "" })),
        }, unit);
      } catch (e) { throw new Error(`${{ link: "Link building", audit: "Audit", grid: "Grid" }[unit]} credits. ${(e as Error).message}`); }
    });
    const offer = { currency: link.currency, packs: link.packs, tiers: link.tiers, audit: { packs: auditOffer.packs, tiers: auditOffer.tiers }, grid: { packs: grid.packs, tiers: grid.tiers } };
    await saveSettings({ linkCreditPlan: { ...now, ...offer } });
    await audit(u.id, "settings.linkCredits", offer);
    return "Packs and prices saved.";
  });
}
export async function savePromos(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), all = (k: string) => f.getAll(k).map(String), percents = all("promoPercent"), untils = all("promoUntil");
    const promos = readPromos(all("promoCode").map((code, i) => ({ code, percent: percents[i] ?? "", until: untils[i] ?? "" })));
    await saveSettings({ linkCreditPlan: { ...(await getSettings()).linkCreditPlan, promos } });
    await audit(u.id, "settings.linkCredits", { promos: promos.length });
    return "Promo codes saved.";
  });
}
/** Whether Business Profile audits use audit credits. */
export async function saveAuditUse(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), chargeAudits = bool(f, "chargeAudits");
    await saveSettings({ linkCreditPlan: { ...(await getSettings()).linkCreditPlan, chargeAudits } });
    await audit(u.id, "settings.linkCredits", { chargeAudits });
    return chargeAudits ? "Saved. Every Business Profile audit now uses one audit credit." : "Saved. Audits do not use credits.";
  });
}

// ---------- Paying ----------
type Went = { ok: true; url: string } | { ok: false; error: string };
async function go(start: () => Promise<string>): Promise<Went> {
  let url = "";
  // the same plain messages a form would show
  const r = await run(async () => { url = await start(); });
  return r?.ok ? { ok: true, url } : { ok: false, error: r?.error ?? "Something went wrong." };
}
/** Starts an order. `campaign`: the one that needs the credits, so that Stripe sends the buyer back to it. */
export async function buyCredits(x: { unit: string; amount: string; promo: string; campaign?: string }): Promise<Went> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  return go(async () => { const unit = readUnit(x.unit); mayUse(u, unit); return startOrder(u, unit, orderAmount(String(x.amount), unit), String(x.promo ?? ""), isUuid(String(x.campaign ?? "")) ? `${CREDITS_PATH}?campaign=${x.campaign}` : CREDITS_PATH); });
}
export async function addCard(): Promise<Went> {
  return go(async () => startCard(await admin(), CREDITS_PATH));
}
/** What an order costs with a promo code. */
export async function tryPromo(x: { unit: string; amount: string; promo: string }): Promise<{ ok: true; price: number; percent: number } | { ok: false; error: string }> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  try {
    const unit = readUnit(x.unit);
    mayUse(u, unit);
    const { price, promo } = await priceOf(unit, orderAmount(String(x.amount), unit), String(x.promo ?? ""));
    return { ok: true, price, percent: promo?.percent ?? 0 };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
/** Called when Stripe sends the buyer back: whether the order is paid, asked at Stripe. */
export async function confirmPayment(id: string): Promise<{ ok: true; paid: boolean; text: string } | { ok: false; error: string }> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  let paid = false, text = "";
  const r = await run(async () => {
    const { state, row } = await confirmOrder(u, String(id));
    paid = state === "paid";
    text = row.kind === "card" ? (paid ? "Your card is saved." : "The card is not saved yet. Reload this page in a minute.")
      : paid ? `Payment received. ${countOf(row.amount, row.unit)}${row.bonus ? ` and ${countOf(row.bonus, "audit")}` : ""} added.` : "The payment is not confirmed yet. The credits are added as soon as Stripe reports it.";
  });
  return r?.ok ? { ok: true, paid, text } : { ok: false, error: r?.error ?? "Something went wrong." };
}
const stopCharging = (plan: CreditPlan): CreditPlan => (plan.auto.charge ? { ...plan, auto: { ...plan.auto, on: false, charge: false } } : plan);
export async function removeSavedCard(): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), { linkCreditPlan: plan } = await getSettings();
    await removeCard(u);
    await saveSettings({ linkCreditPlan: stopCharging(plan) });
    return plan.auto.on && plan.auto.charge ? "Card removed. The automatic top-up is off now." : "Card removed.";
  });
}
export async function savePayments(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), key = str(f, "stripeKey"), mode = /^(?:sk|rk)_(test|live)_[A-Za-z0-9]{10,250}$/.exec(key)?.[1] as "test" | "live" | undefined;
    if (!mode) throw new Error(key.startsWith("pk_") ? "That is the publishable key. Paste the secret key, which starts with sk_." : "That does not look like a Stripe secret key. It starts with sk_test_ or sk_live_.");
    await checkKey(key);
    await saveSettings({ stripeKeyEnc: encrypt(key), stripeMode: mode });
    await audit(u.id, "settings.payments", { on: true, mode });
    // a card is saved in one Stripe account, and in its test or live mode
    if (!(await testCard(key))) {
      await removeCard(u);
      await saveSettings({ linkCreditPlan: stopCharging((await getSettings()).linkCreditPlan) });
      return "Stripe is connected. The card saved before belongs to another key, so it was removed.";
    }
    return "Stripe is connected. Users can pay for credits now.";
  });
}
export async function stopPayments(): Promise<ActionResult> {
  return run(async () => {
    const u = await admin();
    await saveSettings({ stripeKeyEnc: "", stripeMode: "", linkCreditPlan: stopCharging((await getSettings()).linkCreditPlan) });
    await audit(u.id, "settings.payments", { on: false });
    return "Stripe is disconnected. Users ask an admin for credits again.";
  });
}
