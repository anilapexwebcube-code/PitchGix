"use server";
// The forms of the Credits pages. Users buy or ask for credits, and pick their package, card and automatic
// top-up. Admins answer requests, add and remove credits, give packages, and set packages, packs, prices, promo codes and payments.
import { audit, requireAnyTool, requireTool, requireUser } from "@/lib/auth";
import { bool, run, str } from "@/lib/action";
import { encrypt } from "@/lib/crypto";
import { accountOf, getAccount, linkBalance } from "@/lib/link-building/credit-accounts";
import { CREDIT_TOOLS, DEFAULT_PLAN, MAX_NOTE, MAX_ORDER, UNIT_KEYS, countOf, hasPrices, orderAmount, readAuto, readOffer, readPackages, readPromos, readUnit, unitsFor, type CreditUnit } from "@/lib/link-building/credit-plan";
import { autoOrders, cancelPackage, chargeDue, confirmOrder, forgetCards, forgetCustomers, givePackage, orderName, pickPackage, priceOf, removeCard, saveAuto, startCard, startOrder, takePackage, testCard, topUpNow } from "@/lib/link-building/credit-orders";
import { CREDITS_PATH, answerAsk, askCredits, cancelAsk, topBalances, type Balances } from "@/lib/link-building/credits";
import { checkKey } from "@/lib/link-building/stripe";
import { addCredits } from "@/lib/link-building/store";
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
const PACKAGES_PATH = `${CREDITS_PATH}/packages`;
/** The account a form is about: an admin may name another one, anyone else has only their own. */
const accountFor = async (u: { id: string; role: string }, f: FormData) => (u.role === "admin" && isUuid(str(f, "account")) ? str(f, "account") : accountOf(u.id));
/** Nobody pays for credits that none of their tools can use. */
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
    // asking is free, so it is open to all; the admin reads when the user cannot use them yet
    await askCredits(u, amount, [!unitsFor(u.tools).includes(unit) && "(This user does not have a tool for these credits yet.)", noteOf(f)].filter(Boolean).join(" "), unit);
    return `Your request for ${countOf(amount, unit)} was sent to the admins.`;
  });
}
export async function cancelRequest(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  return run(async () => { await cancelAsk(u, str(f, "id")); return "Request cancelled."; });
}
export async function approveRequest(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => { const a = await answerAsk(await admin(), str(f, "id"), true); return `${countOf(a.amount, a.unit)} added to their balance.`; });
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
    await addCredits(u, await accountFor(u, f), remove ? -amount : amount, noteOf(f), unit);
    return `${countOf(amount, unit)} ${remove ? "removed" : "added"}.`;
  });
}
export async function saveAutoTopUp(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireTool("link_building");
  return run(async () => {
    const auto = readAuto({ on: bool(f, "on"), below: str(f, "below"), add: str(f, "add"), promo: str(f, "promo") });
    await saveAuto(u, await accountOf(u.id), auto);
    return auto.on ? `Saved. ${n(auto.add)} are bought with the saved card when fewer than ${auto.below.toLocaleString("en")} are left.` : "Saved. The automatic top-up is off.";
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
    return "Saved. Campaigns that have not started use the new costs.";
  });
}
export async function runTopUp(): Promise<ActionResult> {
  const u = await requireTool("link_building");
  return run(async () => {
    const account = await accountOf(u.id), balance = await linkBalance(account);
    if (!(await topUpNow(u, account))) throw new Error("Nothing was bought: the automatic top-up is off, or the balance is not low any more.");
    await chargeDue();
    const left = await linkBalance(account), { failed } = left > balance ? { failed: null } : await autoOrders(account);
    if (failed) throw new Error(`The card was not charged: ${failed.error}`);
    return left > balance ? `The saved card paid for ${n(left - balance)}. You now have ${n(left)}.` : "The credits are added as soon as the bank confirms the payment.";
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

    // a save of empty lines once took every pack and price off the Credits page
    if (!UNIT_KEYS.some((unit) => hasPrices({ ...now, ...offer }, unit))) throw new Error("Enter at least one price. To stop selling credits, disconnect Stripe instead.");
    // packages nobody has set yet have dollar prices: they are not sold for the same number in another currency
    const moved = offer.currency !== now.currency, packages = moved && JSON.stringify(now.packages) === JSON.stringify(DEFAULT_PLAN.packages) ? [] : now.packages;

    await saveSettings({ linkCreditPlan: { ...now, ...offer, packages } });
    await audit(u.id, "settings.linkCredits", offer);
    return `Packs and prices saved.${!moved ? "" : ` All prices are now in ${offer.currency}, with the numbers you entered. ${packages.length ? "Check the monthly packages too." : "Set the monthly packages next."}`}`;
  });
}
export async function savePackages(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), all = (k: string) => f.getAll(k).map(String), names = all("name"), cols = Object.fromEntries((["id", "month", "year", ...UNIT_KEYS] as const).map((k) => [k, all(k)]));
    const packages = readPackages(names.map((name, i) => ({ name, id: cols.id[i] ?? "", month: cols.month[i] ?? "", year: cols.year[i] ?? "", link: cols.link[i] ?? "", audit: cols.audit[i] ?? "", grid: cols.grid[i] ?? "" })), Number(str(f, "popular") || -1));
    await saveSettings({ linkCreditPlan: { ...(await getSettings()).linkCreditPlan, packages } });
    await audit(u.id, "settings.linkCredits", { packages: packages.length });
    return "Packages saved. Users who have one keep what they picked.";
  });
}
/** Grid credits that users without a package get each month. */
export async function saveFreeGrid(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), freeGrid = Number(str(f, "freeGrid") || NaN);
    if (!Number.isInteger(freeGrid) || freeGrid < 0 || freeGrid > 1_000_000) throw new Error("Use a whole number from 0 to 1,000,000.");
    await saveSettings({ linkCreditPlan: { ...(await getSettings()).linkCreditPlan, freeGrid } });
    await audit(u.id, "settings.linkCredits", { freeGrid });
    return "Saved. Each user gets it from their next month on.";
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
  const u = await requireAnyTool(CREDIT_TOOLS);
  return go(() => startCard(u, CREDITS_PATH));
}
/** Picks a monthly package: to Stripe's page when something is to be paid now. */
export async function choosePackage(x: { id: string; yearly: boolean }): Promise<{ ok: true; url?: string; message?: string } | { ok: false; error: string }> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  let done: { url?: string; message?: string } = {};
  const r = await run(async () => { done = await pickPackage(u, String(x.id), x.yearly === true, PACKAGES_PATH); });
  return r?.ok ? { ok: true, ...done } : { ok: false, error: r?.error ?? "Something went wrong." };
}
export async function stopPackage(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  return run(async () => {
    const id = await accountFor(u, f);
    await cancelPackage(u, id);
    return `The package is cancelled. Nothing more is charged for it.${(await getAccount(id)).auto.on ? " The automatic top-up stays on." : ""}`;
  });
}
/** Admins: a package for some months without a payment, and ending it early. */
export async function giveFreePackage(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), months = Number(str(f, "months"));
    if (!Number.isInteger(months) || months < 1 || months > 36) throw new Error("Months: use a whole number from 1 to 36.");
    await givePackage(u, await accountFor(u, f), str(f, "package"), months);
    return "The user has the package now.";
  });
}
export async function endFreePackage(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => { const u = await admin(); await takePackage(u, await accountFor(u, f)); return "The package has ended."; });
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
      : paid ? (row.error ? `Payment received. ${row.error}` : `Payment received. ${row.detail ? `You have the ${row.detail.package.name} package now.` : `${orderName(row)} added.`}`) : "The payment is not confirmed yet. You get what you bought as soon as Stripe reports it.";
  });
  return r?.ok ? { ok: true, paid, text } : { ok: false, error: r?.error ?? "Something went wrong." };
}
export async function removeSavedCard(_p: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAnyTool(CREDIT_TOOLS);
  return run(async () => { await removeCard(u, await accountFor(u, f)); return "Card removed. The automatic top-up is off."; });
}
/** Admins: switches off the automatic top-up of any user. */
export async function stopTopUp(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), id = await accountFor(u, f);
    await saveAuto(u, id, { ...(await getAccount(id)).auto, on: false });
    return "The automatic top-up is off.";
  });
}
export async function savePayments(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), key = str(f, "stripeKey"), mode = /^(?:sk|rk)_(test|live)_[A-Za-z0-9]{10,250}$/.exec(key)?.[1] as "test" | "live" | undefined;
    if (!mode) throw new Error(key.startsWith("pk_") ? "That is the publishable key. Paste the secret key, which starts with sk_." : "That does not look like a Stripe secret key. It starts with sk_test_ or sk_live_.");
    await checkKey(key);
    await saveSettings({ stripeKeyEnc: encrypt(key), stripeMode: mode });
    await audit(u.id, "settings.payments", { on: true, mode });
    await forgetCustomers();
    // a card is saved in one Stripe account, and in its test or live mode
    if (!(await testCard(key))) {
      const gone = await forgetCards();
      return `Stripe is connected. ${gone === 1 ? "One card saved before belongs" : `${gone} cards saved before belong`} to another key and cannot be charged any more: those users have to save a card again.`;
    }
    return "Stripe is connected. Users can pay for credits now.";
  });
}
/** The secret that signs what Stripe reports. An empty field switches it off. */
export async function saveStripeHook(_p: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async () => {
    const u = await admin(), secret = str(f, "stripeHook");
    if (secret && !/^whsec_[A-Za-z0-9+/=_-]{10,200}$/.test(secret)) throw new Error("That does not look like a signing secret. It starts with whsec_.");
    await saveSettings({ stripeHookEnc: secret ? encrypt(secret) : "" });
    await audit(u.id, "settings.payments", { on: true, mode: (await getSettings()).stripeMode, hook: !!secret });
    return secret ? "Saved. Stripe can report payments and refunds now." : "Saved. Reports from Stripe are switched off.";
  });
}
export async function stopPayments(): Promise<ActionResult> {
  return run(async () => {
    const u = await admin();
    await saveSettings({ stripeKeyEnc: "", stripeMode: "" });
    await audit(u.id, "settings.payments", { on: false });
    return "Stripe is disconnected. Users ask an admin for credits again.";
  });
}
