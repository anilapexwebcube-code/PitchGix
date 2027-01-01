// What users can buy: monthly packages, ready packs, volume prices, promo codes and the automatic top-up. Client-safe, no server imports.
import type { ToolKey } from "@/lib/tools";

/** link: published links of campaigns; audit: Business Profile audits; grid: points of map scans. */
export type CreditUnit = "link" | "audit" | "grid";
/** `per`: how many credits a volume price is for. `step`: the amounts that can be ordered. `start`: what the page suggests. */
export const UNITS: Record<CreditUnit, { name: string; min: number; max: number; step: number; per: number; start: number }> = {
  link: { name: "link building credit", min: 1, max: 10_000, step: 1, per: 1, start: 25 },
  audit: { name: "audit credit", min: 1, max: 500, step: 1, per: 1, start: 10 },
  grid: { name: "grid credit", min: 1000, max: 500_000, step: 1000, per: 1000, start: 10_000 },
};
export const UNIT_KEYS = Object.keys(UNITS) as CreditUnit[];
/** The tools that use each kind of credit. The Credits page shows and sells every kind to everyone who can open it; who has no tool for a kind yet is told so, and keeps what they buy until they do. */
const UNIT_TOOLS: Record<CreditUnit, ToolKey[]> = { link: ["link_building"], audit: ["gmb_audit", "gmb_deep_audit", "gmb_audit_widget"], grid: ["gmb_grid_scan", "gmb_deep_audit"] };
/** The Credits page opens for anyone with one of these. */
export const CREDIT_TOOLS: ToolKey[] = [...new Set(UNIT_KEYS.flatMap((k) => UNIT_TOOLS[k]))];
export const unitsFor = (tools: readonly string[]): CreditUnit[] => UNIT_KEYS.filter((k) => UNIT_TOOLS[k].some((x) => tools.includes(x)));
export const readUnit = (x: unknown): CreditUnit => UNIT_KEYS.find((k) => k === x) ?? "link";
/** "150 link building credits" */
export const countOf = (n: number, unit: CreditUnit) => `${n.toLocaleString("en")} ${UNITS[unit].name}${n === 1 ? "" : "s"}`;

export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "AUD", "CAD"] as const;
export type Currency = (typeof CURRENCIES)[number];
/** `price` is for the whole pack; null = no price is shown. */
export type Pack = { credits: number; price: number | null; popular: boolean; /** audit credits that come with it */ bonus?: number };
/** From this many credits on, every credit of the order costs `price` (grid credits: every 1,000). */
export type Tier = { from: number; price: number };
/** Buys `add` link building credits with the saved card when fewer than `below` are left. Also when it is off, fewer than `below` is a low balance. */
export type AutoTopUp = { on: boolean; below: number; add: number; promo: string };
export const NO_AUTO: AutoTopUp = { on: false, below: 10, add: 100, promo: "" };
/** Credits every month for a price. `year`: the price of twelve months paid at once; null = only by the month. */
export type Package = Record<CreditUnit, number> & { id: string; name: string; month: number; year: number | null; popular: boolean };
/** The package of a user, as it was when they picked it, so later changes here do not touch what they pay. `price` is for the month or the year; 0 = given by an admin. */
export type Held = Record<CreditUnit, number> & { id: string; name: string; price: number; yearly: boolean; currency: Currency };
export type Offer = { packs: Pack[]; tiers: Tier[] };
/** `until`: its last day (YYYY-MM-DD), or empty. */
export type Promo = { code: string; percent: number; until: string };
/** `packs` and `tiers` are those of link building credits. `freeGrid`: grid credits a user without a package gets each month. `chargeAudits`: each Business Profile audit uses an audit credit. */
export type CreditPlan = Offer & { currency: Currency; audit: Offer; grid: Offer; packages: Package[]; freeGrid: number; promos: Promo[]; chargeAudits: boolean };

/** Where an admin starts from; every number can be changed on the Credits page. */
export const DEFAULT_PLAN: CreditPlan = {
  currency: "USD",
  packs: [{ credits: 50, price: 125, popular: false, bonus: 2 }, { credits: 150, price: 350, popular: true, bonus: 10 }, { credits: 300, price: 625, popular: false, bonus: 25 }],
  tiers: [{ from: 1, price: 3 }, { from: 10, price: 2.8 }, { from: 20, price: 2.6 }, { from: 50, price: 2.5 }, { from: 100, price: 2.4 }, { from: 150, price: 2.33 }, { from: 300, price: 2.08 }],
  audit: {
    packs: [{ credits: 5, price: 20, popular: false }, { credits: 20, price: 70, popular: true }, { credits: 50, price: 150, popular: false }],
    tiers: [{ from: 1, price: 4 }, { from: 20, price: 3.5 }, { from: 50, price: 3 }],
  },
  grid: {
    packs: [{ credits: 5000, price: 19, popular: false }, { credits: 15_000, price: 45, popular: true }, { credits: 50_000, price: 129, popular: false }],
    tiers: [{ from: 1000, price: 3.8 }, { from: 15_000, price: 3 }, { from: 50_000, price: 2.58 }],
  },
  packages: [
    { id: "solo", name: "Solo", month: 35, year: 350, link: 10, grid: 5000, audit: 1, popular: false },
    { id: "growth", name: "Growth", month: 79, year: 790, link: 20, grid: 15_000, audit: 3, popular: true },
    { id: "agency", name: "Agency", month: 129, year: 1290, link: 40, grid: 25_000, audit: 5, popular: false },
    { id: "scale", name: "Scale", month: 197, year: 1970, link: 75, grid: 45_000, audit: 10, popular: false },
  ],
  freeGrid: 250,
  promos: [],
  chargeAudits: true,
};
const NO_OFFER: Offer = { packs: [], tiers: [] };
/** Whether any amount of this kind of credit has a price. */
export const hasPrices = (plan: CreditPlan, unit: CreditUnit) => { const { packs, tiers } = offerOf(plan, unit); return tiers.length > 0 || packs.some((p) => p.price !== null); };

/**
 * The plan to use for a saved one. A plan saved before newer parts existed gets those from the defaults, but not their
 * prices when it is in another currency: $35 is not ₹35. One without a single price gets all prices of the defaults, in
 * their currency, so the Credits page always has something to show. To sell nothing, Stripe is disconnected.
 */
export function fullPlan(saved: Partial<CreditPlan> | undefined): CreditPlan {
  const plan: CreditPlan = { ...DEFAULT_PLAN, ...(saved?.currency && saved.currency !== DEFAULT_PLAN.currency && { ...NO_OFFER, audit: NO_OFFER, grid: NO_OFFER, packages: [] }), ...saved };
  const { currency, packs, tiers, audit, grid, packages } = DEFAULT_PLAN;
  return !plan.packages.length && !UNIT_KEYS.some((u) => hasPrices(plan, u)) ? { ...plan, currency, packs, tiers, audit, grid, packages } : plan;
}
/** What the button to more credits says. `pay`: Stripe is connected. An admin can always add some, and is shown how to connect it. */
export function getWord(plan: CreditPlan, units: readonly CreditUnit[], pay: boolean, admin: boolean) {
  const priced = units.some((u) => hasPrices(plan, u));
  return priced && (pay || admin) ? "Buy credits" : admin ? "Get credits" : "Ask for credits";
}
/** What someone with a low balance can do about it. */
export function howToGet(plan: CreditPlan, unit: CreditUnit, pay: boolean, admin: boolean) {
  const ways = pay ? [hasPrices(plan, unit) && "buy credits", plan.packages.some((p) => p[unit] > 0) && "pick a package"].filter((x) => x !== false) : [];
  const text = ways.length ? ways.join(", or ") : admin ? "add credits" : "ask an admin for credits";
  return `${text[0].toUpperCase()}${text.slice(1)}${ways.length > 1 ? "," : ""} on the Credits page.`;
}
/** The plan as a member's browser may have it: without the promo codes. */
export const publicPlan = (plan: CreditPlan): CreditPlan => ({ ...plan, promos: [] });
/** The most credits one order, or one automatic top-up, can have. */
export const MAX_ORDER = 10_000;
export const MAX_PACKS = 6, MAX_TIERS = 8, MAX_PACKAGES = 6, MAX_PROMOS = 20, MAX_NOTE = 300, MAX_WAITING = 5;
const MAX_PRICE = 1_000_000;

export const cents = (n: number) => Math.round(n * 100) / 100;
export const offerOf = (plan: CreditPlan, unit: CreditUnit): Offer => (unit === "link" ? plan : plan[unit]);
export const tierOf = (plan: CreditPlan, n: number, unit: CreditUnit = "link"): Tier | null => offerOf(plan, unit).tiers.findLast((x) => n >= x.from) ?? null;
/** What an amount costs: a pack at its own price, anything else by volume. Null while no price is set for it. `each`: for one credit, or for 1,000 grid credits. */
export function quote(plan: CreditPlan, n: number, unit: CreditUnit = "link"): { total: number; each: number } | null {
  const total = offerOf(plan, unit).packs.find((p) => p.credits === n)?.price ?? null, tier = tierOf(plan, n, unit), { per } = UNITS[unit];
  if (total !== null) return { total, each: (total / n) * per };
  return tier && { total: cents((tier.price * n) / per), each: tier.price };
}
/** Audit credits that come with an amount of link building credits. */
export const bonusOf = (plan: CreditPlan, n: number, unit: CreditUnit = "link") => (unit === "link" && plan.packs.find((p) => p.credits === n)?.bonus) || 0;
/** The next cheaper step, and how many more credits reach it. */
export function nextTier(plan: CreditPlan, n: number, unit: CreditUnit = "link"): (Tier & { more: number }) | null {
  const now = tierOf(plan, n, unit), next = offerOf(plan, unit).tiers.find((x) => x.from > n && (!now || x.price < now.price));
  return next ? { ...next, more: next.from - n } : null;
}
// ---------- Monthly packages ----------
/** `n` months later, at the same time of the day. The 31st becomes the last day of a shorter month. */
export function addMonths(from: Date, n: number): Date {
  const d = new Date(from), day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}
/** How many whole months after `anchor` it is: always counted from there, so a clamped month does not move the ones after it. */
export function monthsSince(anchor: Date, at: Date): number {
  let n = Math.max(0, (at.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + at.getUTCMonth() - anchor.getUTCMonth());
  while (n > 0 && addMonths(anchor, n) > at) n--;
  return n;
}
export const monthsOf = (x: { yearly: boolean }) => (x.yearly ? 12 : 1);
export function holdPackage(plan: CreditPlan, id: string, yearly: boolean): Held {
  const p = plan.packages.find((x) => x.id === id), price = yearly ? p?.year : p?.month;
  if (!p || !price) throw new Error("This package is no longer offered. Reload the page.");
  return { id: p.id, name: p.name, price, yearly, currency: plan.currency, link: p.link, audit: p.audit, grid: p.grid };
}
/** What a bigger package costs now: the difference, for this month and those already paid after it. The day it renews on stays. */
export const raisePrice = (now: Held, to: Held, monthsLeft: number) => cents(((to.price - now.price) / monthsOf(now)) * monthsLeft);

/** "10-19", "300+" */
export const tierRange = ({ tiers }: Pick<Offer, "tiers">, i: number) => { const next = tiers[i + 1], { from } = tiers[i]; return !next ? `${from.toLocaleString("en")}+` : next.from - 1 === from ? String(from) : `${from.toLocaleString("en")}-${(next.from - 1).toLocaleString("en")}`; };

/** A promo code that works on this day (YYYY-MM-DD). Upper and lower case are the same. */
export const promoOf = (plan: CreditPlan, code: string, day: string): Promo | null => plan.promos.find((p) => p.code === code.trim().toUpperCase() && (!p.until || p.until >= day)) ?? null;
export const withPromo = (total: number, promo: { percent: number } | null) => (promo ? cents((total * (100 - promo.percent)) / 100) : total);

const whole = (text: string, label: string, max: number, min = 1) => {
  const n = Number(text.trim() || NaN);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label}: use a whole number from ${min.toLocaleString("en")} to ${max.toLocaleString("en")}.`);
  return n;
};
const inSteps = (n: number, label: string, unit: CreditUnit) => { const { step } = UNITS[unit]; if (n % step) throw new Error(`${label}: use a multiple of ${step.toLocaleString("en")}.`); return n; };
export const orderAmount = (text: string, unit: CreditUnit = "link") => inSteps(whole(text, "Credits", UNITS[unit].max, UNITS[unit].min), "Credits", unit);
const money = (text: string, label: string) => {
  const n = Number(text.trim() || NaN);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_PRICE || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) throw new Error(`${label}: use a price above 0 with at most two decimals.`);
  return cents(n);
};

type Typed = { currency: string; packs: { credits: string; price: string; bonus?: string }[]; popular: number; tiers: { from: string; price: string }[] };
/** Checks what an admin typed for the packs and prices. Empty lines are left out; errors say what to fix. */
export function readOffer(x: Typed, unit: CreditUnit = "link"): Offer & { currency: Currency } {
  const { min, max } = UNITS[unit];
  const currency = CURRENCIES.find((c) => c === x.currency);
  if (!currency) throw new Error("Pick a currency from the list.");
  const packs = x.packs.flatMap((p, i) => (p.credits.trim() || p.price.trim() ? [{ credits: inSteps(whole(p.credits, `Pack ${i + 1}`, max, min), `Pack ${i + 1}`, unit), price: p.price.trim() ? money(p.price, `Pack ${i + 1}`) : null, popular: i === x.popular, ...(p.bonus?.trim() && { bonus: whole(p.bonus, `Pack ${i + 1}, bonus`, UNITS.audit.max, 0) }) }] : [])).sort((a, b) => a.credits - b.credits);
  const tiers = x.tiers.flatMap((p, i) => (p.from.trim() || p.price.trim() ? [{ from: inSteps(whole(p.from, `Volume price ${i + 1}`, max, min), `Volume price ${i + 1}`, unit), price: money(p.price, `Volume price ${i + 1}`) }] : [])).sort((a, b) => a.from - b.from);
  if (packs.length > MAX_PACKS || tiers.length > MAX_TIERS) throw new Error(`Use at most ${MAX_PACKS} packs and ${MAX_TIERS} volume prices.`);
  if (packs.some((p, i) => p.credits === packs[i + 1]?.credits)) throw new Error("Two packs have the same number of credits.");
  if (tiers.some((p, i) => p.from === tiers[i + 1]?.from)) throw new Error("Two volume prices start at the same number of credits.");
  if (tiers.length && tiers[0].from !== min) throw new Error(`Start the volume prices at ${min === 1 ? "1 credit" : `${min.toLocaleString("en")} credits`}, so that every amount has a price.`);
  return { currency, packs, tiers };
}
export const readAuto = (x: { on: boolean; below: string; add: string; promo?: string }): AutoTopUp => ({
  on: x.on, below: whole(x.below, "When the balance drops below", 500), add: whole(x.add, "Credits to add", MAX_ORDER), promo: (x.promo ?? "").trim().toUpperCase(),
});
/** Checks the packages an admin typed. Empty lines are left out. A package keeps its id, so users who have it are still recognised. */
export function readPackages(lines: Record<"id" | "name" | "month" | "year" | CreditUnit, string>[], popular: number): Package[] {
  const all = lines.flatMap((x, i): Package[] => {
    const name = x.name.trim(), label = name || `Package ${i + 1}`;
    if (!name && !x.month.trim()) return [];
    if (!name || name.length > 40) throw new Error(`Package ${i + 1}: enter a name of up to 40 characters.`);
    const n = (unit: CreditUnit) => whole(x[unit].trim() || "0", `${label}, ${UNITS[unit].name}s`, UNITS[unit].max, 0);
    const p = { id: x.id.trim() || name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name, month: money(x.month, `${label}, a month`), year: x.year.trim() ? money(x.year, `${label}, a year`) : null, link: n("link"), audit: n("audit"), grid: n("grid"), popular: i === popular };
    if (!p.link && !p.audit && !p.grid) throw new Error(`${label}: give it some credits.`);
    return [p];
  }).sort((a, b) => a.month - b.month);
  if (all.length > MAX_PACKAGES) throw new Error(`Use at most ${MAX_PACKAGES} packages.`);
  if (new Set(all.map((p) => p.id)).size < all.length) throw new Error("Two packages have the same name.");
  return all;
}
/** Checks the promo codes an admin typed. Empty lines are left out. */
export function readPromos(lines: { code: string; percent: string; until: string }[]): Promo[] {
  const promos = lines.flatMap((x, i) => {
    const code = x.code.trim().toUpperCase(), label = `Promo code ${i + 1}`;
    if (!code && !x.percent.trim()) return [];
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) throw new Error(`${label}: use 3 to 24 letters, digits, - or _.`);
    if (x.until && !/^\d{4}-\d{2}-\d{2}$/.test(x.until)) throw new Error(`${label}: pick its last day again.`);
    return [{ code, percent: whole(x.percent, `${label}, percent off`, 90), until: x.until }];
  });
  if (promos.length > MAX_PROMOS) throw new Error(`Use at most ${MAX_PROMOS} promo codes.`);
  if (new Set(promos.map((p) => p.code)).size < promos.length) throw new Error("Two promo codes are the same.");
  return promos;
}
