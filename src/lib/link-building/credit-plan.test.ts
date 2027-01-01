import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PLAN, UNIT_KEYS, addMonths, bonusOf, countOf, fullPlan, getWord, hasPrices, holdPackage, howToGet, monthsSince, nextTier, orderAmount, promoOf, publicPlan, quote, raisePrice, readAuto, readOffer, readPackages, readPromos, tierOf, tierRange, withPromo, type CreditPlan } from "./credit-plan";

const plan: CreditPlan = {
  ...DEFAULT_PLAN, packs: [{ credits: 50, price: 100, popular: false }, { credits: 150, price: null, popular: true }],
  tiers: [{ from: 1, price: 3 }, { from: 10, price: 2.8 }, { from: 100, price: 2.35 }],
};
const typed = { currency: "USD", popular: 0, packs: [{ credits: "50", price: "" }], tiers: [{ from: "1", price: "3" }] };

test("credits: a pack has its own price, any other amount the volume price", () => {
  assert.deepEqual(quote(plan, 50), { total: 100, each: 2 });
  assert.equal(quote(plan, 9)?.total, 27);
  assert.equal(quote(plan, 10)?.total, 28);
  assert.equal(quote(plan, 150)?.total, 352.5, "a pack without a price falls back to the volume price");
  assert.equal(quote({ ...plan, tiers: [] }, 7), null);
});
test("credits: volume steps", () => {
  assert.equal(tierOf(plan, 99)?.price, 2.8);
  assert.deepEqual(nextTier(plan, 25), { from: 100, price: 2.35, more: 75 });
  assert.equal(nextTier(plan, 100), null);
  assert.deepEqual([0, 1, 2].map((i) => tierRange(plan, i)), ["1-9", "10-99", "100+"]);
});
test("credits: an amount is a whole number within the limits", () => {
  for (const bad of ["", " ", "0", "-5", "1.5", "10001", "abc", "Infinity"]) assert.throws(() => orderAmount(bad), /whole number/, bad);
  assert.equal(orderAmount(" 25 "), 25);
});
test("credits: packs and prices are checked, sorted, and empty lines left out", () => {
  const r = readOffer({ ...typed, popular: 1, packs: [{ credits: "300", price: "625" }, { credits: "50", price: "" }, { credits: "", price: "" }] });
  assert.deepEqual(r.packs, [{ credits: 50, price: null, popular: true }, { credits: 300, price: 625, popular: false }]);
  assert.throws(() => readOffer({ ...typed, packs: [{ credits: "50", price: "" }, { credits: "50", price: "" }] }), /same number/);
  assert.throws(() => readOffer({ ...typed, packs: [{ credits: "", price: "5" }] }), /Pack 1/);
  assert.throws(() => readOffer({ ...typed, tiers: [{ from: "10", price: "3" }] }), /Start the volume prices at 1/);
  assert.throws(() => readOffer({ ...typed, tiers: [{ from: "1", price: "2.555" }] }), /two decimals/);
  assert.throws(() => readOffer({ ...typed, currency: "XXX" }), /currency/);
  assert.equal(readOffer({ ...typed, tiers: [{ from: "1", price: "1.1" }] }).tiers[0].price, 1.1);
});
test("credits: the automatic top-up needs both numbers", () => {
  assert.deepEqual(readAuto({ on: true, below: "10", add: "100" }), { on: true, below: 10, add: 100, promo: "" });
  assert.throws(() => readAuto({ on: true, below: "0", add: "100" }));
  assert.throws(() => readAuto({ on: false, below: "10", add: "" }));
});
test("credits: audit and grid credits have their own packs, prices and amounts", () => {
  const p = DEFAULT_PLAN;
  assert.deepEqual([quote(p, 20, "audit")?.total, quote(p, 10, "audit")?.total, quote(p, 60, "audit")?.total], [70, 40, 180]);
  assert.deepEqual([quote(p, 5000, "grid")?.total, quote(p, 10_000, "grid")?.total, quote(p, 20_000, "grid")?.total], [19, 38, 60]);
  assert.equal(quote(p, 15_000, "grid")?.each, 3);
  assert.deepEqual([bonusOf(p, 150), bonusOf(p, 151), bonusOf(p, 50, "audit")], [10, 0, 0]);
  assert.equal(orderAmount("3000", "grid"), 3000);
  for (const bad of ["500", "1500", "501000"]) assert.throws(() => orderAmount(bad, "grid"), bad);
  assert.throws(() => orderAmount("501", "audit"));
  assert.throws(() => readOffer({ ...typed, packs: [], tiers: [{ from: "1", price: "3" }] }, "grid"));
  assert.throws(() => readOffer({ ...typed, packs: [], tiers: [{ from: "2000", price: "3" }] }, "grid"), /Start the volume prices at 1,000/);
  assert.equal(countOf(1, "audit"), "1 audit credit");
});
test("credits: promo codes", () => {
  const promos = readPromos([{ code: " launch20 ", percent: "20", until: "2026-12-31" }, { code: "", percent: "", until: "" }]), p = { ...DEFAULT_PLAN, promos };
  assert.deepEqual(promos, [{ code: "LAUNCH20", percent: 20, until: "2026-12-31" }]);
  assert.equal(promoOf(p, "Launch20", "2026-12-31")?.percent, 20);
  assert.equal(promoOf(p, "LAUNCH20", "2027-01-01"), null);
  assert.equal(promoOf(p, "", "2026-12-01"), null);
  assert.equal(withPromo(19.99, promos[0]), 15.99);
  assert.throws(() => readPromos([{ code: "AB", percent: "20", until: "" }]));
  assert.throws(() => readPromos([{ code: "ABC", percent: "100", until: "" }]));
  assert.throws(() => readPromos([{ code: "ABC", percent: "10", until: "" }, { code: "abc", percent: "5", until: "" }]), /same/);
  assert.ok(!JSON.stringify(publicPlan(p)).includes("LAUNCH20"), "members never get the codes");
});
test("credits: a plan saved before audit and grid credits existed still works", () => {
  const old = fullPlan({ currency: "INR", packs: [], tiers: [{ from: 1, price: 250 }], auto: { on: true, below: 5, add: 20 } } as unknown as CreditPlan);
  assert.equal(old.currency, "INR"); assert.equal(old.freeGrid, 250);
  // the prices of the defaults are in dollars, so they are not used in another currency
  assert.deepEqual([old.grid.packs, old.audit.tiers, old.packages], [[], [], []]);
  assert.deepEqual(UNIT_KEYS.map((u) => hasPrices(old, u)), [true, false, false]);
  const dollars = fullPlan({ currency: "USD", packs: [], tiers: [] });
  assert.equal(dollars.grid.packs.length, 3); assert.ok(dollars.packages.length > 0);
  assert.deepEqual(UNIT_KEYS.map((u) => hasPrices(dollars, u)), [false, true, true]);
});
test("credits: a plan that was saved without a single price shows the standard prices", () => {
  const none = { packs: [], tiers: [] }, wiped = fullPlan({ ...none, currency: "INR", audit: none, grid: none, packages: [], chargeAudits: false, freeGrid: 100 });
  assert.deepEqual(wiped, { ...DEFAULT_PLAN, chargeAudits: false, freeGrid: 100 });
  // one price is enough to be a choice
  assert.deepEqual(fullPlan({ ...none, currency: "INR", audit: none, grid: { packs: [], tiers: [{ from: 1000, price: 300 }] }, packages: [] }).packs, []);
});
test("credits: nobody is told to buy what has no price or cannot be paid", () => {
  const none: CreditPlan = { ...DEFAULT_PLAN, currency: "INR", packs: [], tiers: [], audit: { packs: [], tiers: [] }, grid: { packs: [], tiers: [] }, packages: [] }, packs = { ...DEFAULT_PLAN, packages: [] };
  assert.deepEqual([getWord(none, UNIT_KEYS, true, false), getWord(DEFAULT_PLAN, UNIT_KEYS, false, false), getWord(DEFAULT_PLAN, UNIT_KEYS, true, false)], ["Ask for credits", "Ask for credits", "Buy credits"]);
  assert.deepEqual([getWord(none, UNIT_KEYS, true, true), getWord(DEFAULT_PLAN, UNIT_KEYS, false, true)], ["Get credits", "Buy credits"]);
  assert.equal(howToGet(DEFAULT_PLAN, "link", true, false), "Buy credits, or pick a package, on the Credits page.");
  assert.equal(howToGet(packs, "grid", true, false), "Buy credits on the Credits page.");
  assert.equal(howToGet({ ...none, packages: DEFAULT_PLAN.packages }, "link", true, false), "Pick a package on the Credits page.");
  assert.equal(howToGet(DEFAULT_PLAN, "link", false, false), "Ask an admin for credits on the Credits page.");
  assert.equal(howToGet(none, "link", true, true), "Add credits on the Credits page.");
});
test("credits: a month from the 31st ends on the last day of a shorter one, and the day does not move", () => {
  const from = new Date("2027-01-31T10:00:00Z"), day = (n: number) => addMonths(from, n).toISOString().slice(0, 10);
  assert.deepEqual([day(0), day(1), day(2), day(13)], ["2027-01-31", "2027-02-28", "2027-03-31", "2028-02-29"]);
  assert.equal(monthsSince(from, new Date("2027-02-28T09:59:59Z")), 0);
  assert.equal(monthsSince(from, new Date("2027-02-28T10:00:00Z")), 1);
  assert.equal(monthsSince(from, new Date("2027-03-30T10:00:00Z")), 1);
  assert.equal(monthsSince(from, new Date("2026-12-01T00:00:00Z")), 0);
});
test("credits: what a bigger package costs in the middle of what is paid", () => {
  const held = (id: string, yearly: boolean) => holdPackage(DEFAULT_PLAN, id, yearly);
  assert.equal(raisePrice(held("solo", false), held("growth", false), 1), 44);
  assert.equal(raisePrice(held("solo", true), held("growth", true), 9), 330);
  assert.throws(() => holdPackage(DEFAULT_PLAN, "gone", false), /no longer/);
});
test("credits: packages an admin typed", () => {
  const line = { id: "", name: "Small Shop", month: "10", year: "", link: "5", audit: "", grid: "100" };
  assert.deepEqual(readPackages([{ ...line, id: "big", name: "Big", month: "20", year: "200" }, line, { ...line, name: "", month: "" }], 0), [
    { id: "small-shop", name: "Small Shop", month: 10, year: null, link: 5, audit: 0, grid: 100, popular: false }, { id: "big", name: "Big", month: 20, year: 200, link: 5, audit: 0, grid: 100, popular: true }]);
  assert.throws(() => readPackages([line, line], -1), /same name/);
  assert.throws(() => readPackages([{ ...line, link: "0", grid: "0" }], -1), /some credits/);
  assert.throws(() => readPackages([{ ...line, month: "" }], -1), /price/);
});
