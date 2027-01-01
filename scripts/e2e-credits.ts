// Local end-to-end check of the credits: the move to a balance for each team (migration 0040) and then for each user (0041), what
// links, audits and map scans use, packages with their renewals, payments, refunds and the automatic top-up. Stripe is played by this script, nothing is
// charged. It makes its own database next to the one in .env and drops it again.
//   npm run e2e:credits
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadEnv } from "../src/lib/env";
loadEnv();

const url = new URL(process.env.DATABASE_URL!), NAME = "pitchgix_e2e_credits";
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("This check only runs next to a local database.");
const main = new Client({ connectionString: url.toString() });
await main.connect();
await main.query(`drop database if exists ${NAME} with (force)`);
await main.query(`create database ${NAME}`);
url.pathname = `/${NAME}`;
process.env.DATABASE_URL = url.toString();
process.env.APP_URL = "http://localhost:3999";

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try { await fn(); passed++; console.log("  ok  ", name); }
  catch (e) { console.error("  FAIL", name, "\n      ", (e as Error).stack?.split("\n").slice(0, 6).join("\n       ")); process.exitCode = 1; }
};

// ---------- The database as it was before, with things in it ----------
const HOUSE = "00000000-0000-4000-8000-000000000001", folder = path.join(process.cwd(), "drizzle");
const old = new Pool({ connectionString: url.toString(), max: 1 }), q = async (text: string, values: unknown[] = []) => (await old.query(text, values)).rows;
/** Runs the migrations before this one. */
const migrateBefore = async (tag: string) => {
  const some = fs.mkdtempSync(path.join(os.tmpdir(), "pitchgix-before-"));
  fs.cpSync(folder, some, { recursive: true });
  const journal = JSON.parse(fs.readFileSync(path.join(some, "meta", "_journal.json"), "utf8"));
  journal.entries = journal.entries.filter((x: { tag: string }) => x.tag < tag);
  fs.writeFileSync(path.join(some, "meta", "_journal.json"), JSON.stringify(journal));
  await migrate(drizzle(old), { migrationsFolder: some });
  fs.rmSync(some, { recursive: true });
};
/** Runs the statements of one migration once more. */
const again = async (file: string) => { for (const part of fs.readFileSync(path.join(folder, file), "utf8").split("--> statement-breakpoint")) await q(part); };
await migrateBefore("0040");
const team = async (name: string) => (await q("insert into teams (name, tools) values ($1, $2) returning id", [name, '["link_building","gmb_audit","gmb_grid_scan","gmb_deep_audit"]']))[0].id as string;
const person = async (name: string, role: string, teamId: string | null) => (await q("insert into users (email, name, password_hash, role, team_id) values ($1, $2, '-', $3, $4) returning id", [`${name.toLowerCase()}@e2e.invalid`, name, role, teamId]))[0].id as string;
const red = await team("Red"), blue = await team("Blue"), boss = await person("Boss", "admin", null), ann = await person("Ann", "member", red), ben = await person("Ben", "member", red), cat = await person("Cat", "member", blue), dan = await person("Dan", "member", null);
const RATES = { citation: { credits: 1, limit: 50 }, niche: { credits: 5, limit: 20 }, city: { credits: 8, limit: 20 } };
await q("insert into settings (key, value) values ('workspace', $1), ('credits:card', $2)", [
  JSON.stringify({ linkRates: RATES, gridMonthlyCredits: 1000, linkCreditPlan: { currency: "USD", auto: { on: true, below: 700, add: 50, charge: true, promo: "" }, packs: [{ credits: 50, price: 125, popular: false, bonus: 2 }], tiers: [{ from: 1, price: 3 }] } }),
  JSON.stringify({ customer: "cus_old", method: "pm_old", last4: "1111", network: "Visa", expires: "01/30" }),
]);
await q("insert into grid_usage (month, used) values (to_char(now() at time zone 'UTC', 'YYYY-MM'), 300)");
await q("insert into link_credits (unit, kind, amount, note) values ('link', 'topup', 40, 'Start'), ('grid', 'topup', 500, 'Bought'), ('audit', 'topup', 3, 'Start')");
await q("insert into link_credits (unit, kind, amount, note, ref) values ('grid', 'usage', -100, 'Scan', gen_random_uuid())");
await q("insert into link_credit_asks (user_id, unit, amount, currency) values ($1, 'link', 7, 'USD'), ($2, 'link', 9, 'USD')", [ann, dan]);
await q("insert into credit_orders (user_id, kind, unit, amount, price, currency, status, paid_at) values ($1, 'buy', 'link', 50, 125, 'USD', 'paid', now())", [ann]);
await q("insert into credit_orders (user_id, kind, unit, amount, price, currency, status, paid_at) values ($1, 'card', 'link', 0, 0, 'USD', 'paid', now() - interval '1 day'), ($2, 'card', 'link', 0, 0, 'USD', 'paid', now())", [ann, boss]);
await q("insert into credit_orders (user_id, kind, unit, amount, price, currency, status) values ($1, 'buy', 'link', 50, 125, 'USD', 'created'), ($2, 'buy', 'link', 60, 125, 'USD', 'created')", [cat, dan]);
const campaign = async (name: string, status: string, owner: string) => (await q("insert into link_campaigns (name, status, owner_id, business, rates, start_date, launched_at, links, credits) select $1, $2, $3::uuid, '{}', case when $2 = 'draft' then null else $4::jsonb end, case when $2 = 'draft' then null else current_date end, case when $2 = 'draft' then null else now() end, 3, 3 returning id", [name, status, owner, JSON.stringify(RATES)]))[0].id as string;
const running = await campaign("Old running", "active", ann), draft = await campaign("Old draft", "draft", ann);

console.log("Migration");
const sums = async () => Object.fromEntries((await q("select account_id || ' ' || unit || ' ' || pool as k, sum(amount)::int as n from link_credits group by 1")).map((r) => [r.k, r.n]));
await check("everything that was there belongs to the workspace, with the card and the paid top-up", async () => {
  await migrateBefore("0041");
  assert.deepEqual(await sums(), { [`${HOUSE} link pack`]: 40, [`${HOUSE} grid pack`]: 400, [`${HOUSE} audit pack`]: 3, [`${HOUSE} grid month`]: 800 });
  const [house] = await q("select * from credit_accounts where id = $1", [HOUSE]);
  assert.deepEqual([house.customer, house.payer_id, house.card.last4, house.card.customer, house.auto], ["cus_old", boss, "1111", undefined, { on: true, below: 50, add: 50, promo: "" }]);
  assert.equal((await q("select 1 from settings where key = 'credits:card'")).length, 0);
});
await check("campaigns that started are paid, and the old default costs became one credit a link", async () => {
  assert.deepEqual((await q("select id, prepaid from link_campaigns order by number")).map((r) => [r.id, r.prepaid]), [[running, true], [draft, false]]);
  const [{ value }] = await q("select value from settings where key = 'workspace'");
  assert.deepEqual([value.linkRates.niche, value.linkRates.city], [{ credits: 1, limit: 20 }, { credits: 1, limit: 20 }]);
});
await check("a request that waits is for the team of who asked", async () => {
  const rows = await q("select a.user_id, c.team_id, c.id from link_credit_asks a join credit_accounts c on c.id = a.account_id");
  assert.equal(rows.find((r) => r.user_id === ann)?.team_id, red);
  assert.equal(rows.find((r) => r.user_id === dan)?.id, HOUSE);
});
await check("a payment page that is still open pays for the team of who opened it; what was paid stays with the workspace", async () => {
  const rows = await q("select o.amount, o.status, a.team_id, a.id from credit_orders o join credit_accounts a on a.id = o.account_id where o.kind = 'buy' order by o.amount, o.status");
  assert.deepEqual(rows.map((r) => [r.amount, r.status, r.team_id ?? r.id]), [[50, "created", blue], [50, "paid", HOUSE], [60, "created", HOUSE]]);
  await q("delete from credit_orders where status = 'created'");
});
await check("it can run again without changing anything", async () => {
  const was = [await sums(), await q("select * from credit_accounts order by id"), await q("select prepaid, id from link_campaigns order by id"), await q("select value from settings order by key")];
  await again("0040_team_credits.sql");
  assert.deepEqual([await sums(), await q("select * from credit_accounts order by id"), await q("select prepaid, id from link_campaigns order by id"), await q("select value from settings order by key")], was);
});
const eve = await person("Eve", "member", red);
await check("then each user gets their own: what they bought and used, the package goes to who pays for it, and no credit is lost", async () => {
  const [{ id: R }] = await q("select id from credit_accounts where team_id = $1", [red]);
  const line = (account: string, unit: string, pool: string, kind: string, amount: number, owner: string | null) => q("insert into link_credits (account_id, unit, pool, kind, amount, note, owner_id) values ($1, $2, $3, $4, $5, 'x', $6)", [account, unit, pool, kind, amount, owner]);
  await q("update credit_accounts set payer_id = $2, package = '{\"id\":\"solo\",\"name\":\"Solo\",\"price\":35}', renews = true, paid_until = now() + interval '9 days', period_end = now() + interval '9 days', card = '{\"last4\":\"2222\"}', auto = auto || '{\"on\": true}' where id = $1", [R, ann]);
  await line(R, "link", "pack", "purchase", 100, ann); await line(R, "link", "pack", "usage", -20, ann);
  await line(R, "link", "pack", "purchase", 40, ben); await line(R, "link", "pack", "usage", -10, ben);
  await line(R, "link", "pack", "usage", -15, eve);
  await line(R, "audit", "pack", "topup", 5, null);
  await line(R, "grid", "month", "monthly", 250, null); await line(R, "grid", "month", "usage", -50, ben);
  await line(HOUSE, "link", "pack", "purchase", 10, boss);
  await q("insert into credit_orders (account_id, user_id, kind, unit, amount, price, currency, status, paid_at) values ($1, $2, 'buy', 'link', 40, 100, 'USD', 'paid', now())", [R, ben]);
  const total = async () => (await q("select unit, sum(amount)::int as n from link_credits group by 1 order by 1")), was = await total();
  await migrate(drizzle(old), { migrationsFolder: folder });
  const of = async (id: string) => Object.fromEntries((await q("select unit || ' ' || pool as k, sum(l.amount)::int as n from link_credits l join credit_accounts a on a.id = l.account_id where a.user_id = $1 group by 1 having sum(l.amount) <> 0", [id])).map((r) => [r.k, r.n]));
  assert.deepEqual([await of(ann), await of(ben), await of(eve), await of(boss)], [{ "link pack": 65, "audit pack": 5, "grid month": 200 }, { "link pack": 30 }, {}, { "link pack": 10 }]);
  assert.deepEqual([(await sums())[`${HOUSE} link pack`], await total()], [40, was]);
  const accounts = await q("select user_id, package->>'name' as package, renews, card->>'last4' as card, (auto->>'on')::boolean as auto from credit_accounts"), mine = (id: string | null) => accounts.find((r) => r.user_id === id);
  assert.deepEqual([mine(ann), mine(boss)?.card, mine(null)?.card, mine(ben)?.package, mine(ben)?.card], [{ user_id: ann, package: "Solo", renews: true, card: "2222", auto: false }, "1111", null, null, null]);
  assert.equal((await q("select 1 from credit_orders o join credit_accounts a on a.id = o.account_id where o.user_id is distinct from a.user_id")).length, 0);
  assert.equal((await q("select 1 from link_credit_asks o join credit_accounts a on a.id = o.account_id where o.user_id is distinct from a.user_id")).length, 0);
});
await check("that can run again too", async () => {
  const was = [await sums(), await q("select * from credit_accounts order by id")];
  await again("0041_user_credits.sql");
  assert.deepEqual([await sums(), await q("select * from credit_accounts order by id")], was);
  // the rest starts with empty accounts
  await q("delete from link_credits where account_id <> $1", [HOUSE]);
  await q("delete from credit_orders where amount = 40");
  await q("update credit_accounts set package = null, renews = false, paid_until = null, card = null, customer = null, period_end = now() where user_id = $1", [ann]);
});
await old.end();

// ---------- Stripe, played here ----------
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const made = new Map<string, Any>(), sessions = new Map<string, Any>(), intents = new Map<string, Any>(), disputes: Any[] = [], cards = new Set(["pm_old"]);
/** `lost`: the card is charged, but the answer does not arrive. */
const stripe = { charges: 0, decline: false, down: false, lost: false, badKey: false, n: 0 };
const cardMethod = (id: string) => ({ id, card: { brand: "visa", last4: id.slice(-4), exp_month: 4, exp_year: 2031 } });
const real = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const at = new URL(String(input));
  if (at.hostname !== "api.stripe.com") return real(input, init);
  if (stripe.down) throw new Error("no answer");
  const f = Object.fromEntries(new URLSearchParams(init?.body ? String(init.body) : at.search)), once = (init?.headers as Any)["Idempotency-Key"], p = at.pathname.replace("/v1", ""), post = init?.method === "POST";
  const answer = (x: Any, status = 200) => Response.json(x, { status }), no = (message: string, status = 400, code = "") => answer({ error: { message, code } }, status);
  if (stripe.badKey) return no("Invalid API Key", 401);
  if (once && made.has(once)) return answer(made.get(once)!);
  const keep = (x: Any) => { if (once) made.set(once, x); return answer(x); };
  const [, kind, id, what] = p.split("/");
  if (p === "/checkout/sessions" && post) {
    const x: Any = { id: `cs_${++stripe.n}`, url: `https://checkout.stripe.com/${stripe.n}`, status: "open", payment_status: "unpaid", mode: f.mode, customer: f.customer ?? null, order: f.client_reference_id, client_reference_id: f.client_reference_id,
      amount_total: f.mode === "payment" ? Number(f["line_items[0][price_data][unit_amount]"]) : null, currency: f["line_items[0][price_data][currency]"] ?? null, payment_intent: null, setup_intent: null };
    sessions.set(x.id, x);
    return keep(x);
  }
  if (kind === "checkout") {
    const x = sessions.get(what);
    if (!x) return no("No such session", 404);
    if (p.endsWith("/expire")) { if (x.status !== "open") return no("Not open"); x.status = "expired"; }
    return answer(x);
  }
  if (p === "/customers") return answer({ id: `cus_${++stripe.n}` });
  if (kind === "payment_methods") { if (!cards.has(id)) return no("No such card", 404); if (what === "detach") cards.delete(id); return answer(cardMethod(id)); }
  if (p === "/payment_intents" && post) {
    if (stripe.decline) return no("Your card was declined.", 402, "card_declined");
    stripe.charges++;
    const x: Any = { id: `pi_${++stripe.n}`, customer: f.customer, metadata: { order: f["metadata[order]"] }, status: "succeeded", amount_received: Number(f.amount), currency: f.currency, payment_method: f.payment_method, latest_charge: { id: "ch", receipt_url: "https://pay.stripe.com/r", amount_refunded: 0, disputed: false } };
    intents.set(x.id, x);
    if (stripe.lost) { keep(x); throw new Error("the answer got lost"); }
    return keep(x);
  }
  if (p === "/payment_intents") return answer({ data: [...intents.values()].filter((x) => x.customer === f.customer) });
  if (kind === "payment_intents") return intents.has(id) ? answer(intents.get(id)!) : no("No such payment", 404);
  if (kind === "disputes") return answer({ data: disputes.filter((x) => x.payment_intent === f.payment_intent) });
  return no(`Not played: ${p}`, 404);
}) as typeof fetch;
/** The buyer pays, or saves a card, on the page that was opened last. */
function pay(card = `pm_${4000 + stripe.n}`, x = [...sessions.values()].at(-1)!) {
  const i: Any = { id: `pi_${++stripe.n}`, status: "succeeded", amount_received: x.amount_total, currency: x.currency, payment_method: cardMethod(card), latest_charge: { id: "ch", receipt_url: "https://pay.stripe.com/r", amount_refunded: 0, disputed: false } };
  assert.equal(x.status, "open", "the page is open");
  cards.add(card);
  x.status = "complete"; x.payment_status = "paid";
  if (x.mode === "payment") { x.payment_intent = i; intents.set(i.id, i); } else x.setup_intent = { payment_method: cardMethod(card) };
  return { order: x.order as string, intent: i };
}

// ---------- The app's own code ----------
const { db, t, pool } = await import("../src/db"), { and, desc, eq, sql } = await import("drizzle-orm");
const { encrypt } = await import("../src/lib/crypto"), { getSettings, saveSettings } = await import("../src/lib/settings");
const acc = await import("../src/lib/link-building/credit-accounts"), orders = await import("../src/lib/link-building/credit-orders"), store = await import("../src/lib/link-building/store"), credits = await import("../src/lib/link-building/credits");
const { addMonths } = await import("../src/lib/link-building/credit-plan"), { signedByStripe } = await import("../src/lib/link-building/stripe");
const { dashboardCounts } = await import("../src/lib/dashboard");
const audits = await import("../src/lib/gmb/audit-credits"), grid = await import("../src/lib/gmb/grid/credits");
const TOOLS = ["link_building", "gmb_audit", "gmb_grid_scan"];
const user = (id: string, name: string, role: "admin" | "member" = "member") => ({ id, name, role, email: `${name.toLowerCase()}@e2e.invalid`, tools: TOOLS });
const Boss = user(boss, "Boss", "admin"), Ann = user(ann, "Ann"), Ben = user(ben, "Ben"), Cat = user(cat, "Cat"), Dan = user(dan, "Dan");
const R = await acc.accountOf(ann), B = await acc.accountOf(cat), teammate = await acc.accountOf(ben);
const now = async (id: string) => { const x = await acc.balances(id); return { link: [x.link.month, x.link.extra], audit: [x.audit.month, x.audit.extra], grid: [x.grid.month, x.grid.extra] }; };
const account = async (id: string) => (await db.select().from(t.creditAccounts).where(eq(t.creditAccounts.id, id)))[0];
const lastOrder = async (id: string) => (await db.select().from(t.creditOrders).where(eq(t.creditOrders.accountId, id)).orderBy(desc(t.creditOrders.createdAt)).limit(1))[0];
const kinds = async (id: string, kind: string) => (await db.select({ unit: t.linkCredits.unit, amount: t.linkCredits.amount }).from(t.linkCredits).where(and(eq(t.linkCredits.accountId, id), sql`${t.linkCredits.kind} = ${kind}`)).orderBy(t.linkCredits.id)).map((x) => `${x.unit} ${x.amount}`);
/** As if the account had lived `days` days more. */
const later = async (id: string, days: number) => {
  const back = sql.raw(`interval '${days} days'`), a = t.creditAccounts, o = t.creditOrders;
  await db.update(a).set({ anchor: sql`${a.anchor} - ${back}`, periodStart: sql`${a.periodStart} - ${back}`, periodEnd: sql`${a.periodEnd} - ${back}`, paidUntil: sql`${a.paidUntil} - ${back}` }).where(eq(a.id, id));
  await db.update(o).set({ createdAt: sql`${o.createdAt} - ${back}`, checkedAt: sql`${o.checkedAt} - ${back}` }).where(eq(o.accountId, id));
  await db.update(t.linkCredits).set({ createdAt: sql`${t.linkCredits.createdAt} - ${back}` }).where(eq(t.linkCredits.accountId, id));
  const old = (x: string) => new Date(Date.parse(x) - days * 86_400_000).toISOString();
  for (const { id: order, detail: d } of await db.select().from(o).where(eq(o.accountId, id))) if (d) await db.update(o).set({ detail: { ...d, ...(d.until && { until: old(d.until) }), ...(d.term && { term: { ...d.term, anchor: old(d.term.anchor), to: old(d.term.to) } }) } }).where(eq(o.id, order));
};
/** Stripe paid all of an order back. */
const refund = async (order: string) => {
  const [{ stripePayment, price }] = await db.select().from(t.creditOrders).where(eq(t.creditOrders.id, order));
  intents.get(stripePayment!)!.latest_charge.amount_refunded = Math.round(price * 100);
  await orders.hook({ type: "charge.refunded", data: { object: { payment_intent: stripePayment } } });
};
const orderOf = async (id: string) => (await db.select().from(t.creditOrders).where(eq(t.creditOrders.id, id)))[0];
/** A call to Stripe that got no answer is made again after five minutes. */
const soon = () => db.update(t.creditOrders).set({ checkedAt: sql`now() - interval '6 minutes'` }).where(eq(t.creditOrders.status, "charging"));
const tick = () => orders.creditsTick(Date.now() + 30_000);
const pick = async (who: typeof Ann, id: string, yearly = false) => orders.pickPackage(who, id, yearly, "/credits/packages");
const activity = async (campaignId: string, n: number) => db.insert(t.linkActivities).values(Array.from({ length: n }, (_, i) => ({ campaignId, month: 1, kind: "niche" as const, dueOn: "2026-12-30", targetUrl: `https://client.example/${i}`, anchorText: `a${i}` }))).returning({ id: t.linkActivities.id });

try {
  await saveSettings({ stripeKeyEnc: encrypt("sk_test_played"), stripeMode: "test" });
  console.log("Balances");
  await check("everyone starts with their own free grid credits, also two people of one team", async () => {
    assert.equal(new Set([R, B, teammate, HOUSE]).size, 4);
    for (const id of [R, B, teammate]) assert.deepEqual(await now(id), { link: [0, 0], audit: [0, 0], grid: [250, 0] });
    assert.deepEqual(await now(HOUSE), { link: [0, 40], audit: [0, 3], grid: [800, 400] });
  });
  await check("someone without a team has their own too, an admin gets those of admins, and work of removed users is the workspace's", async () => {
    assert.equal((await credits.topBalances(Dan))?.grid?.left, 250);
    assert.deepEqual((await now(await acc.accountOf(boss))).grid, [1000, 0]);
    assert.deepEqual([await acc.accountOf(null), await acc.accountOf("00000000-0000-4000-8000-0000000000ff")], [HOUSE, HOUSE]);
  });
  await check("free grid credits start again each month and do not add up", async () => {
    await grid.spend(100, { id: running, name: "Shop", ownerId: cat });
    assert.deepEqual((await now(B)).grid, [150, 0]);
    await later(B, 62);
    assert.deepEqual((await now(B)).grid, [250, 0]);
    assert.deepEqual(await kinds(B, "expired"), ["grid -150"]);
  });
  await check("an approved request goes to who asked, a member sees no credits of others", async () => {
    const { waiting } = await credits.listAsks(Boss);
    await credits.answerAsk(Boss, waiting.find((x) => x.userId === ann)!.id, true);
    assert.deepEqual([(await now(R)).link, (await now(teammate)).link], [[0, 7], [0, 0]]);
    await assert.rejects(store.addCredits(Ann, R, 5, "", "link"), /Only an admin/);
    assert.equal((await credits.pickAccount(Ann, B)).id, R, "?account= is only for admins");
    assert.equal((await credits.pickAccount(Ben, R)).id, teammate, "nor for someone of the same team");
    assert.equal((await credits.pickAccount(Boss, B)).id, B);
  });

  console.log("Links");
  const mine = await campaign2("New running", ann), [l1, l2, l3] = await activity(mine, 9);
  async function campaign2(name: string, owner: string) {
    const [x] = await db.insert(t.linkCampaigns).values({ name, status: "active", ownerId: owner, business: {} as never, rates: { citation: { credits: 1, limit: 9 }, niche: { credits: 1, limit: 9 }, city: { credits: 1, limit: 9 } }, startDate: "2026-12-30", launchedAt: new Date(), links: 9, credits: 9 }).returning({ id: t.linkCampaigns.id });
    return x.id;
  }
  await check("a link is paid when it is published, once, and comes back when it is set back", async () => {
    await store.setLinkPosted(Boss, mine, l1.id, true, "https://a.example/1");
    await store.setLinkPosted(Boss, mine, l1.id, true, "https://a.example/other");
    assert.deepEqual((await now(R)).link, [0, 6]);
    assert.equal(await store.usedBy(mine), 1);
    await store.setLinkPosted(Boss, mine, l1.id, false, null);
    assert.deepEqual((await now(R)).link, [0, 7]);
    await store.setLinkPosted(Boss, mine, l1.id, true, "https://a.example/1");
    assert.deepEqual((await now(R)).link, [0, 6]);
  });
  await check("without credits a link waits and stays planned", async () => {
    await store.addCredits(Boss, R, -6, "", "link");
    await assert.rejects(store.setLinkPosted(Boss, mine, l2.id, true, "https://a.example/2"), /0 link building credits left and this link needs 1/);
    assert.equal((await db.select().from(t.linkActivities).where(eq(t.linkActivities.id, l2.id)))[0].status, "planned");
    await assert.rejects(store.addCredits(Boss, R, -1, "", "link"), /Only 0/);
  });
  await check("a campaign that was paid at its start is not charged again", async () => {
    const [x] = await activity(running, 2);
    await store.setLinkPosted(Boss, running, x.id, true, "https://a.example/old");
    assert.deepEqual([(await now(R)).link, (await now(HOUSE)).link], [[0, 0], [0, 40]]);
  });

  await check("making, submitting, approving and starting a campaign is free, also with no credits at all", async () => {
    const { EMPTY } = await import("../src/lib/link-building/wizard-data"), { NEW_STRATEGY, newTarget } = await import("../src/lib/link-building/strategy-data");
    const business = { ...EMPTY, name: "Client", slug: "client", siteCategory: "Services", address: "1 Road", city: "Pune", country: "India", phone: "+91 98765 43210", website: "https://client.example" };
    const target = { ...newTarget(null), keywords: { primary: ["plumber"], generic: ["click here"], branded: ["Client"], partial: ["plumber in Pune", "local plumber"] } };
    const strategy = { ...NEW_STRATEGY, months: [{ id: crypto.randomUUID(), drip: 10, target, lines: [{ id: crypto.randomUUID(), kind: "niche" as const, quantity: 5, delay: 0, page: "main" }] }] };
    const { id } = await store.createCampaign(Cat, { business, strategy });
    const need = await store.campaignNeeds(Cat, id);
    assert.deepEqual([need?.credits, need?.balance, need?.missing], [5, 0, 5]);
    await store.submitCampaign(Cat, id);
    await store.moveCampaign(Boss, id, "approve");
    await store.launchCampaign(Boss, id);
    const c = (await store.getCampaign(Cat, id))!;
    assert.deepEqual([c.status, c.used, c.prepaid, (await now(B)).link], ["active", 0, false, [0, 0]]);
    await assert.rejects(store.setLinkPosted(Boss, id, (await db.select().from(t.linkActivities).where(eq(t.linkActivities.campaignId, id)))[0].id, true, "https://a.example/c"), /0 link building credits left/);
    await store.deleteCampaign(Boss, id);
    assert.deepEqual((await now(B)).link, [0, 0], "nothing was used, so nothing comes back");
  });

  console.log("Audits and map scans");
  const audit = { id: "00000000-0000-4000-8000-0000000000a1", business: "Shop", ownerId: ann };
  await check("an audit uses one credit; without one it does not start; it comes back when every check failed", async () => {
    await assert.rejects(db.transaction((tx) => audits.takeAuditCredit(tx, audit)), grid.NoCreditsError);
    await store.addCredits(Boss, R, 1, "", "audit");
    await db.transaction((tx) => audits.takeAuditCredit(tx, audit));
    assert.equal(await audits.auditsLeft(ann), 0);
    await db.transaction((tx) => audits.returnAuditCredit(tx, { id: audit.id, results: { a: { ok: false }, b: { ok: true } } }, "Shop"));
    assert.equal(await audits.auditsLeft(ann), 0, "one check worked: it counts");
    for (let i = 0; i < 2; i++) await db.transaction((tx) => audits.returnAuditCredit(tx, { id: audit.id, results: { a: { ok: false } } }, "Shop"));
    assert.equal(await audits.auditsLeft(ann), 1, "back, and only once");
    for (let i = 0; i < 2; i++) await db.transaction((tx) => audits.retakeAuditCredit(tx, audit));
    assert.equal(await audits.auditsLeft(ann), 0, "a check is tried again: it is used again, once");
    await db.transaction((tx) => audits.returnAuditCredit(tx, { id: audit.id, results: { a: { ok: false } } }, "Shop"));
    assert.equal(await audits.auditsLeft(ann), 1);
  });
  await check("a running map scan holds the credits of its user, not those of a teammate", async () => {
    const config = { points: [{ lat: 1, lng: 1 }, { lat: 1, lng: 2 }], keywords: ["plumber"], business: { name: "Shop", country: "IN" } };
    const [scan] = await db.insert(t.gridScans).values({ config: config as never, createdBy: ben }).returning();
    await db.insert(t.gridResults).values({ scanId: scan.id, position: 0, keyword: "plumber", data: { biz: [], points: config.points.map(() => ({ s: 0, list: [], rank: null })) } as never });
    await db.transaction((tx) => grid.holdForScan(tx, ann, 250));
    await assert.rejects(db.transaction((tx) => grid.holdForScan(tx, ben, 250)), /250 grid credits and 248 are left, because other scans/);
    await db.delete(t.gridScans).where(eq(t.gridScans.id, scan.id));
  });
  await check("a map scan needs its credits, uses those of the month first and writes one line", async () => {
    await assert.rejects(db.transaction((tx) => grid.holdForScan(tx, ann, 251)), /251 grid credits and 250 are left/);
    await store.addCredits(Boss, R, 1000, "", "grid");
    await db.transaction((tx) => grid.holdForScan(tx, ann, 1250));
    for (const n of [200, 100]) await grid.spend(n, { id: mine, name: "Shop", ownerId: ann });
    assert.deepEqual((await now(R)).grid, [0, 950]);
    assert.deepEqual(await kinds(R, "usage").then((x) => x.filter((y) => y.startsWith("grid"))), ["grid -250", "grid -50"]);
  });
  await check("two at once cannot use the same last credit", async () => {
    await store.addCredits(Boss, R, 1, "", "link");
    const both = await Promise.allSettled([store.setLinkPosted(Boss, mine, l2.id, true, "https://a.example/2"), store.setLinkPosted(Boss, mine, l3.id, true, "https://a.example/3")]);
    assert.deepEqual(both.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
    assert.deepEqual((await now(R)).link, [0, 0]);
  });

  console.log("Buying");
  let bought: ReturnType<typeof pay>;
  await check("a pack is added once Stripe says it is paid, once, with its bonus", async () => {
    assert.match(await orders.startOrder(Ann, "link", 50, "", "/credits"), /^https:\/\/checkout/);
    const { id } = await lastOrder(R);
    assert.equal((await orders.confirmOrder(Ann, id)).state, "waiting");
    assert.deepEqual((await now(R)).link, [0, 0]);
    bought = pay();
    await assert.rejects(orders.confirmOrder(Ben, id), /does not exist/);
    await Promise.all([orders.confirmOrder(Ann, id), orders.hook({ type: "checkout.session.completed", data: { object: { client_reference_id: id } } }), tick()]);
    assert.deepEqual([(await now(R)).link, (await now(R)).audit], [[0, 50], [0, 3]]);
    assert.equal((await lastOrder(R)).receipt, "https://pay.stripe.com/r");
    assert.equal((await account(R)).card, null, "a pack does not save the card");
  });
  await check("what one person buys, nobody else of the team gets, sees or can use", async () => {
    assert.deepEqual(await now(teammate), { link: [0, 0], audit: [0, 0], grid: [250, 0] });
    assert.deepEqual([(await credits.topBalances(Ann))?.link?.left, (await credits.topBalances(Ben))?.link?.left], [50, 0]);
    const x = await credits.pickAccount(Ben, R), rows = await credits.allTransactions(x, { show: "all", units: ["link", "audit", "grid"] });
    assert.deepEqual([rows.map((r) => `${r.unit} ${r.kind}`), (await orders.listOrders(x)).length], [["grid monthly"], 0]);
    const theirs = await campaign2("Of Ben", ben), [l] = await activity(theirs, 1);
    await assert.rejects(store.setLinkPosted(Boss, theirs, l.id, true, "https://a.example/ben"), /0 link building credits left/);
    await assert.rejects(db.transaction((tx) => audits.takeAuditCredit(tx, { id: crypto.randomUUID(), business: "Shop", ownerId: ben })), grid.NoCreditsError);
    // and the other way round
    await orders.startOrder(Ben, "link", 50, "", "/credits");
    await orders.confirmOrder(Ben, pay().order);
    assert.deepEqual([(await now(teammate)).link, (await now(R)).link], [[0, 50], [0, 50]]);
    await store.setLinkPosted(Boss, theirs, l.id, true, "https://a.example/ben");
    assert.deepEqual([(await now(teammate)).link, (await now(R)).link], [[0, 49], [0, 50]]);
  });
  await check("another team, or none, changes nothing about someone's credits", async () => {
    for (const teamId of [blue, null, red]) {
      await db.update(t.users).set({ teamId }).where(eq(t.users.id, ben));
      assert.deepEqual([await acc.accountOf(ben), (await now(teammate)).link, (await now(B)).link], [teammate, [0, 49], [0, 0]]);
    }
  });
  await check("a payment of another amount gives nothing", async () => {
    await orders.startOrder(Cat, "link", 50, "", "/credits");
    const x = [...sessions.values()].at(-1)!, { order } = pay();
    x.amount_total = 100;
    assert.equal((await orders.confirmOrder(Cat, order)).state, "waiting");
    assert.deepEqual((await now(B)).link, [0, 0]);
  });
  await check("half of it paid back takes half back, all of it takes the rest, never more than is left", async () => {
    const hook = () => orders.hook({ type: "charge.refunded", data: { object: { id: "ch", payment_intent: bought.intent.id } } });
    bought.intent.latest_charge.amount_refunded = 6250;
    await hook(); await hook();
    assert.deepEqual([(await now(R)).link, (await now(R)).audit], [[0, 25], [0, 2]]);
    await store.addCredits(Boss, R, -10, "", "link");
    bought.intent.latest_charge.amount_refunded = 12500;
    await hook();
    assert.deepEqual([(await now(R)).link, (await now(R)).audit], [[0, 0], [0, 1]]);
  });
  await check("a dispute counts while the bank keeps the money", async () => {
    await orders.startOrder(Ann, "audit", 5, "", "/credits");
    const { order, intent } = pay();
    await orders.confirmOrder(Ann, order);
    assert.deepEqual((await now(R)).audit, [0, 6]);
    intent.latest_charge.disputed = true;
    disputes.push({ payment_intent: intent.id, status: "won", amount: 2000 });
    const hook = () => orders.hook({ type: "charge.dispute.created", data: { object: { id: "dp", payment_intent: intent.id } } });
    await hook();
    assert.deepEqual((await now(R)).audit, [0, 6]);
    disputes[0].status = "needs_response";
    await hook();
    assert.deepEqual((await now(R)).audit, [0, 1]);
    disputes[0].status = "won";
    await hook(); await hook();
    assert.deepEqual([(await now(R)).audit, (await orderOf(order)).refunded], [[0, 6], 0], "won: they come back, once");
    await store.addCredits(Boss, R, -5, "", "audit");
  });
  await check("a message that comes while the key is wrong or missing is asked for again", async () => {
    const message = { type: "checkout.session.completed", data: { object: { client_reference_id: (await lastOrder(B)).id } } };
    stripe.badKey = true;
    await assert.rejects(orders.hook(message), (e: { noKey?: boolean }) => e.noKey === true);
    stripe.badKey = false;
    const { stripeKeyEnc } = await getSettings();
    await saveSettings({ stripeKeyEnc: "" });
    await assert.rejects(orders.hook(message), (e: { noKey?: boolean }) => e.noKey === true);
    await saveSettings({ stripeKeyEnc });
  });

  console.log("Packages");
  await check("a package starts at once, saves the card, and its credits are used first", async () => {
    await store.addCredits(Boss, R, 5, "", "link");
    assert.ok("url" in (await pick(Ann, "solo")));
    const { order } = pay("pm_1001");
    await orders.confirmOrder(Ann, order);
    assert.deepEqual(await now(R), { link: [10, 5], audit: [1, 1], grid: [5000, 950] });
    const x = await account(R);
    assert.deepEqual([x.package?.name, x.renews, x.card?.last4], ["Solo", true, "1001"]);
    assert.deepEqual([(await account(teammate)).package, (await account(teammate)).card, (await now(teammate)).link], [null, null, [0, 49]], "not for a teammate");
    assert.equal(x.paidUntil?.getTime(), addMonths(x.anchor, 1).getTime());
    await store.setLinkPosted(Boss, mine, l1.id, false, null);
    await store.setLinkPosted(Boss, mine, l1.id, true, "https://a.example/1");
    assert.deepEqual((await now(R)).link, [9, 6], "the link from before the package came back as a bought credit");
  });
  await check("only its user, or an admin, changes it; the same one cannot be bought twice", async () => {
    await assert.rejects(orders.removeCard(Ben, R), /Only the user/);
    await assert.rejects(orders.cancelPackage(Ben, R), /Only the user/);
    await assert.rejects(pick(Ann, "solo"), /already have the Solo/);
    await assert.rejects(pick(Ann, "solo", true), /Cancel the Solo package first/);
    await assert.rejects(orders.removeCard(Ann, R), /Cancel the package first/);
  });
  await check("a bigger one starts at once for the difference, and gives the difference in credits", async () => {
    await pick(Ann, "growth");
    const first = [...sessions.values()].at(-1)!;
    assert.equal(first.amount_total, 4400);
    await pick(Ann, "growth");
    assert.equal(first.status, "expired", "the page opened before is closed");
    const until = (await account(R)).paidUntil?.getTime();
    await orders.confirmOrder(Ann, pay("pm_1002").order);
    assert.deepEqual(await now(R), { link: [19, 6], audit: [3, 1], grid: [15000, 950] });
    const x = await account(R);
    assert.deepEqual([x.package?.name, x.paidUntil?.getTime(), x.card?.last4, cards.has("pm_1001")], ["Growth", until, "1002", false]);
  });
  await check("the next month is charged to the card; the old credits end and bought ones stay", async () => {
    await later(R, 31);
    assert.deepEqual((await now(R)).link, [0, 6], "not paid yet: no credits of the month");
    const n = stripe.charges;
    await Promise.all([tick(), tick()]);
    await tick();
    assert.equal(stripe.charges, n + 1, "charged once");
    assert.deepEqual(await now(R), { link: [20, 6], audit: [3, 1], grid: [15000, 950] });
    const x = await account(R), o = await lastOrder(R);
    assert.deepEqual([o.kind, o.price, o.status], ["renew", 79, "paid"]);
    assert.ok(acc.active(x));
  });
  await check("a smaller one starts at the next payment, and can be taken back", async () => {
    assert.ok("message" in (await pick(Ann, "solo")));
    assert.deepEqual([(await account(R)).package?.name, (await account(R)).next?.name], ["Growth", "Solo"]);
    await pick(Ann, "growth");
    assert.equal((await account(R)).next, null);
    await pick(Ann, "solo");
    await later(R, 31);
    await tick();
    assert.deepEqual([(await account(R)).package?.name, (await account(R)).next, (await now(R)).link, (await lastOrder(R)).price], ["Solo", null, [10, 6], 35]);
  });
  await check("a payment that fails is tried once a day; after a week the package ends", async () => {
    stripe.decline = true;
    await later(R, 31);
    await tick(); await tick();
    const failed = () => db.$count(t.creditOrders, and(eq(t.creditOrders.accountId, R), eq(t.creditOrders.status, "failed")));
    const n = await failed();
    assert.match((await lastOrder(R)).error, /declined/);
    const unpaid = async (role: "admin" | "member", adminLinks = false) => (await dashboardCounts({ id: role === "admin" ? boss : ann, role }, ["link_building"], new Date(), new Date(), { adminLinks })).packagesUnpaid;
    assert.deepEqual([await unpaid("admin"), await unpaid("member"), await unpaid("member", true)], [1, 0, 1], "the dashboard of admins");
    await later(R, 1);
    await tick();
    assert.equal(await failed(), n + 1);
    assert.equal((await account(R)).package?.name, "Solo");
    await later(R, 7);
    await tick();
    const x = await account(R);
    assert.deepEqual([x.package, x.renews, await now(R)], [null, false, { link: [0, 6], audit: [0, 1], grid: [250, 950] }]);
    stripe.decline = false;
  });
  await check("after a failed payment a new card saves the package", async () => {
    await pick(Ann, "solo");
    await orders.confirmOrder(Ann, pay("pm_1003").order);
    stripe.decline = true;
    await later(R, 31);
    await tick();
    stripe.decline = false;
    await orders.startCard(Ann, "/credits");
    await orders.confirmOrder(Ann, pay("pm_1004").order);
    await later(R, 1);
    await tick();
    assert.deepEqual([(await account(R)).card?.last4, (await now(R)).link, acc.active(await account(R))], ["1004", [10, 6], true]);
  });
  await check("no answer from Stripe: the same charge is asked again, and made once", async () => {
    await later(R, 31);
    stripe.down = true;
    await tick();
    assert.equal((await lastOrder(R)).status, "charging");
    stripe.down = false;
    await db.update(t.creditOrders).set({ checkedAt: sql`now() - interval '6 minutes'` }).where(eq(t.creditOrders.status, "charging"));
    const n = stripe.charges;
    await tick();
    assert.deepEqual([stripe.charges, (await lastOrder(R)).status, (await now(R)).link], [n + 1, "paid", [10, 6]]);
  });
  await check("a cancelled one stays until its last day, and nothing more is charged", async () => {
    await orders.cancelPackage(Ann, R);
    assert.deepEqual((await now(R)).link, [10, 6]);
    const n = stripe.charges;
    await later(R, 31);
    await tick();
    assert.deepEqual([stripe.charges, (await account(R)).package, await now(R)], [n, null, { link: [0, 6], audit: [0, 1], grid: [250, 950] }]);
  });
  await check("a year is paid at once and its credits come each month; raising it costs the difference for the months left", async () => {
    await pick(Ann, "solo", true);
    assert.equal([...sessions.values()].at(-1)!.amount_total, 35000);
    await orders.confirmOrder(Ann, pay("pm_1005").order);
    const n = stripe.charges;
    for (let i = 0; i < 3; i++) { await later(R, 31); await tick(); assert.deepEqual((await now(R)).link, [10, 6], `month ${i + 2}`); }
    assert.equal(stripe.charges, n);
    await pick(Ann, "growth", true);
    assert.equal([...sessions.values()].at(-1)!.amount_total, Math.round((790 - 350) / 12 * 9 * 100));
    await assert.rejects(orders.givePackage(Boss, R, "scale", 1), /pays for a package/);
  });
  await check("a package that is paid back in full ends", async () => {
    const [paid] = await db.select().from(t.creditOrders).where(and(eq(t.creditOrders.accountId, R), eq(t.creditOrders.price, 350)));
    intents.get(paid.stripePayment!)!.latest_charge.amount_refunded = 35000;
    await orders.hook({ type: "charge.refunded", data: { object: { payment_intent: paid.stripePayment } } });
    assert.deepEqual([(await account(R)).package, (await now(R)).link], [null, [0, 6]]);
  });
  await check("an admin gives a package without a payment, for some months", async () => {
    await assert.rejects(orders.givePackage(Ann, R, "scale", 1), /Only an admin/);
    await orders.givePackage(Boss, B, "agency", 2);
    assert.deepEqual((await now(B)).link, [40, 0]);
    await later(B, 31);
    await tick();
    assert.deepEqual((await now(B)).link, [40, 0]);
    await later(B, 31);
    await tick();
    assert.deepEqual([(await account(B)).package, await now(B)], [null, { link: [0, 0], audit: [0, 0], grid: [250, 0] }]);
  });

  console.log("Payments that cross each other, or are paid back");
  const start = async (id: string, yearly = false) => { await pick(Cat, id, yearly); const { order } = pay(); await orders.confirmOrder(Cat, order); return order; };
  const none = async () => { const x = await account(B); if (x.renews) await orders.cancelPackage(Cat, B); await later(B, 400); await acc.balances(B); assert.equal((await account(B)).package, null); };
  await check("the difference to a bigger package, paid after the smaller one ended, gives no package", async () => {
    await start("solo");
    await pick(Cat, "scale");
    const page = [...sessions.values()].at(-1)!;
    await orders.cancelPackage(Cat, B);
    await later(B, 32);
    const { order } = pay(undefined, page);
    await orders.confirmOrder(Cat, order);
    assert.equal((await account(B)).package, null);
    assert.match((await orderOf(order)).error, /difference/);
    await refund(order);
    assert.deepEqual((await now(B)).link, [0, 0]);
  });
  await check("no difference is sold in the last hour of what was paid", async () => {
    await start("solo");
    await later(B, ((await account(B)).paidUntil!.getTime() - Date.now()) / 86_400_000 - 0.02);
    await assert.rejects(pick(Cat, "growth"), /within the hour/);
    await none();
  });
  await check("the difference paid back: the smaller package is there again, with its credits", async () => {
    await start("solo");
    const order = await start("growth");
    assert.deepEqual((await now(B)).link, [20, 0]);
    await refund(order);
    assert.deepEqual([(await account(B)).package?.name, (await account(B)).renews, await now(B)], ["Solo", true, { link: [10, 0], audit: [1, 0], grid: [5000, 0] }]);
  });
  await check("an old month paid back leaves the month that was paid later", async () => {
    const [first] = await db.select().from(t.creditOrders).where(and(eq(t.creditOrders.accountId, B), eq(t.creditOrders.status, "paid"), eq(t.creditOrders.kind, "package"), eq(t.creditOrders.price, 35))).orderBy(desc(t.creditOrders.createdAt)).limit(1);
    await later(B, 31);
    await tick();
    const paid = await lastOrder(B);
    assert.deepEqual([paid.kind, paid.status], ["renew", "paid"]);
    await refund(first.id);
    assert.deepEqual([(await account(B)).package?.name, (await now(B)).link], ["Solo", [10, 0]]);
    await refund(paid.id);
    assert.deepEqual([(await account(B)).package, (await now(B)).link], [null, [0, 0]], "the month that runs");
  });
  await check("paid twice in two tabs: one of them paid back leaves the package", async () => {
    await pick(Cat, "solo");
    const one = [...sessions.values()].at(-1)!, { order: a } = pay(undefined, one);
    // the second page was opened at the same moment, so the first could not close it
    const [{ id: b }] = await db.insert(t.creditOrders).values({ accountId: B, userId: cat, kind: "package", unit: "link", amount: 0, price: 35, currency: "USD", detail: (await orderOf(a)).detail, stripeSession: "cs_twin" }).returning();
    const twin = { ...one, id: "cs_twin", order: b, status: "open" };
    sessions.set("cs_twin", twin);
    pay(undefined, twin);
    await orders.confirmOrder(Cat, a); await orders.confirmOrder(Cat, b);
    const x = await account(B);
    assert.equal(x.paidUntil?.getTime(), addMonths(x.anchor, 2).getTime());
    await refund(a);
    assert.deepEqual([(await account(B)).package?.name, (await account(B)).paidUntil?.getTime()], ["Solo", addMonths(x.anchor, 1).getTime()]);
    await refund(b);
    assert.equal((await account(B)).package, null);
  });
  await check("the answer to a renewal got lost: it is found at Stripe, not charged again", async () => {
    await start("solo");
    await later(B, 31);
    stripe.lost = true;
    const n = stripe.charges;
    await tick();
    stripe.lost = false;
    assert.equal((await lastOrder(B)).status, "charging");
    await assert.rejects(pick(Cat, "solo"), /being made right now/);
    await soon(); await tick();
    assert.deepEqual([stripe.charges, (await lastOrder(B)).status, (await now(B)).link], [n + 1, "paid", [10, 0]]);
  });
  await check("a renewal that never reached Stripe is dropped once the user paid by hand", async () => {
    await later(B, 31);
    stripe.down = true;
    await tick();
    stripe.down = false;
    const renewal = await lastOrder(B), n = stripe.charges;
    assert.equal(renewal.status, "charging");
    // as the tick does after five minutes, just before the user picks a package
    await db.update(t.creditOrders).set({ status: "created" }).where(eq(t.creditOrders.id, renewal.id));
    await start("solo");
    await tick();
    assert.deepEqual([stripe.charges, (await orderOf(renewal.id)).status, (await account(B)).paidUntil?.getTime()], [n, "expired", addMonths((await account(B)).anchor, 1).getTime()]);
  });
  await check("a page that is still open when the card is charged is closed, or counts when it was just paid", async () => {
    stripe.decline = true;
    await later(B, 31);
    await tick();
    stripe.decline = false;
    await pick(Cat, "solo");
    const page = [...sessions.values()].at(-1)!;
    pay(undefined, page);
    await later(B, 1);
    const n = stripe.charges;
    await tick();
    assert.deepEqual([stripe.charges, (await now(B)).link, (await account(B)).paidUntil?.getTime()], [n, [10, 0], addMonths((await account(B)).anchor, 1).getTime()]);
  });
  await check("someone who is disabled: their card is charged no more, and what is paid stays until its end", async () => {
    await orders.saveAuto(Cat, B, { on: true, below: 5, add: 50, promo: "" });
    const { method } = (await account(B)).card!;
    await db.update(t.users).set({ active: false }).where(eq(t.users.id, cat));
    assert.deepEqual([await orders.releaseCard(cat), await orders.releaseCard(cat), await orders.releaseCard(dan)], [true, false, false]);
    const x = await account(B), n = stripe.charges;
    assert.deepEqual([x.card, x.customer, x.renews, x.auto.on, x.package?.name, cards.has(method)], [null, null, false, false, "Solo", false]);
    await tick();
    assert.equal(stripe.charges, n);
    await db.update(t.users).set({ active: true }).where(eq(t.users.id, cat));
    await assert.rejects(pick(Cat, "solo"), /Save a card first/);
    await orders.startCard(Cat, "/credits");
    await orders.confirmOrder(Cat, pay().order);
    await pick(Cat, "solo");
    assert.equal((await account(B)).renews, true);
  });
  await check("someone who was disabled while Stripe's page was open: the package is theirs, their card is not kept", async () => {
    await none();
    await pick(Cat, "solo");
    await db.update(t.users).set({ active: false }).where(eq(t.users.id, cat));
    await orders.releaseCard(cat);
    await orders.confirmOrder(Cat, pay("pm_gone").order);
    const x = await account(B);
    assert.deepEqual([x.package?.name, x.renews, x.card, cards.has("pm_gone"), (await now(B)).link], ["Solo", false, null, false, [10, 0]]);
    await db.update(t.users).set({ active: true }).where(eq(t.users.id, cat));
  });
  await check("a page from before another Stripe key does not stand in the way", async () => {
    await none();
    await pick(Cat, "solo");
    const { id } = await lastOrder(B);
    sessions.delete([...sessions.keys()].at(-1)!);
    await start("growth");
    assert.deepEqual([(await orderOf(id)).status, (await account(B)).package?.name], ["expired", "Growth"]);
  });
  await check("no renewal is charged while someone is on Stripe's page for a package", async () => {
    await later(B, 31);
    await pick(Cat, "solo");
    const page = [...sessions.values()].at(-1)!, n = stripe.charges;
    await tick();
    assert.deepEqual([page.status, stripe.charges], ["open", n]);
    await orders.confirmOrder(Cat, pay(undefined, page).order);
    await tick();
    assert.deepEqual([(await account(B)).package?.name, stripe.charges], ["Solo", n]);
    await none();
    await orders.removeCard(Cat, B);
  });

  console.log("Automatic top-up");
  await check("when the balance drops below the line the card is charged, once", async () => {
    await assert.rejects(orders.saveAuto(Cat, B, { on: true, below: 5, add: 50, promo: "" }), /Save a card first/);
    await orders.saveAuto(Ann, R, { on: true, below: 6, add: 50, promo: "" });
    const n = stripe.charges;
    const planned = await db.select({ id: t.linkActivities.id }).from(t.linkActivities).where(and(eq(t.linkActivities.campaignId, mine), eq(t.linkActivities.status, "planned"))).limit(2);
    for (const [i, x] of planned.entries()) await store.setLinkPosted(Boss, mine, x.id, true, `https://a.example/t${i}`);
    await tick(); await tick();
    assert.deepEqual([stripe.charges, (await now(R)).link, await kinds(R, "auto")], [n + 1, [0, 54], ["link 50"]]);
    assert.equal(await orders.topUpNow(Ann, R), false, "not low any more");
    await assert.rejects(orders.topUpNow(Ben, R), /Only the user/);
  });
  await check("a balance that is already low is topped up too; not once it was switched off", async () => {
    await store.addCredits(Boss, R, -54, "", "link");
    const n = stripe.charges, x = await account(R);
    await db.transaction((tx) => acc.orderTopUp(tx, x, false));
    await orders.saveAuto(Ann, R, { ...x.auto, on: false });
    await tick();
    assert.deepEqual([stripe.charges, (await lastOrder(R)).status], [n, "expired"]);
    await orders.saveAuto(Ann, R, x.auto);
    await tick(); await tick();
    assert.deepEqual([stripe.charges, (await now(R)).link], [n + 1, [0, 50]]);
  });
  await check("a top-up that is paid back is not bought again at once", async () => {
    const n = stripe.charges;
    await refund((await lastOrder(R)).id);
    await tick();
    assert.deepEqual([stripe.charges, (await account(R)).auto.on, (await now(R)).link], [n, false, [0, 0]]);
  });
  await check("a card that is refused is tried after a day, and after three times once a week", async () => {
    await orders.saveAuto(Ann, R, { ...(await account(R)).auto, on: true });
    stripe.decline = true;
    const failed = () => db.$count(t.creditOrders, and(eq(t.creditOrders.accountId, R), eq(t.creditOrders.kind, "auto"), eq(t.creditOrders.status, "failed")));
    await tick(); await tick();
    assert.equal(await failed(), 1);
    for (const [days, n] of [[1, 2], [1, 3], [1, 3], [5, 3], [1, 4]]) { await later(R, days); await tick(); assert.equal(await failed(), n); }
    stripe.decline = false;
    await store.addCredits(Boss, R, 50, "", "link");
  });

  console.log("The rest");
  await check("messages from Stripe need its signature", () => {
    const body = '{"a":1}', at = Math.floor(Date.now() / 1000), sign = (secret: string, when = at) => `t=${when},v1=${createHmac("sha256", secret).update(`${when}.${body}`).digest("hex")}`;
    assert.equal(signedByStripe(body, sign("whsec_x"), "whsec_x"), true);
    assert.equal(signedByStripe(body, sign("whsec_y"), "whsec_x"), false);
    assert.equal(signedByStripe(`${body} `, sign("whsec_x"), "whsec_x"), false);
    assert.equal(signedByStripe(body, sign("whsec_x", at - 600), "whsec_x"), false);
    assert.equal(signedByStripe(body, "", "whsec_x"), false);
  });
  await check("a user's data lists their packages by name", async () => {
    const { dataRows } = await import("../src/lib/users/data"), { rows } = await dataRows(Boss, cat, "creditOrders", {});
    assert.ok(rows.some((r) => r.name === "Solo package") && rows.some((r) => r.name === "50 link building credits"), rows.map((r) => r.name).join());
  });
  await check("the lists: balance after each line, and every user with their own credits for an admin", async () => {
    const x = await acc.getAccount(R), all = { show: "all" as const, units: ["link", "audit", "grid"] as ("link" | "audit" | "grid")[] };
    const rows = await credits.allTransactions(x, all);
    for (const unit of all.units) assert.equal(rows.find((r) => r.unit === unit)!.balance, (await acc.balances(R))[unit].left);
    assert.ok(rows.every((r) => !r.ownerId || r.ownerId === ann), "nothing of others");
    assert.equal((await credits.listTransactions(x, { ...all, page: 1 })).total, rows.length);
    const { rows: people, shown, total } = await credits.listAccounts(Boss), links = (name: string) => people.find((r) => r.user?.name === name)?.left.link;
    assert.deepEqual([people.map((r) => r.user?.name ?? "Workspace"), shown, total], [["Workspace", "Ann", "Ben", "Boss", "Cat", "Dan", "Eve"], 6, 6]);
    assert.deepEqual([links("Ann"), links("Ben")], [(await now(R)).link[0] + (await now(R)).link[1], 49]);
    assert.deepEqual((await credits.listAccounts(Boss, { q: "ben@" })).rows.map((r) => r.user?.name), ["Ben"]);
    await assert.rejects(credits.listAccounts(Ann), /Only an admin/);
    assert.ok((await orders.listOrders(x)).length > 0);
    assert.equal((await credits.dailyUse(x, "link", 30, "Asia/Kolkata")).length, 30);
    assert.equal((await credits.useByCampaign(x, 4)).rows[0].name, "New running");
  });
  await check("an admin reads what every user bought in one history, a member only their own", async () => {
    const all = { show: "all" as const, units: ["link", "audit", "grid"] as ("link" | "audit" | "grid")[] }, own = await acc.getAccount(await acc.accountOf(boss)), annOwn = await acc.getAccount(R);
    assert.equal(credits.historyOf(Ann, annOwn, ""), annOwn, "nobody else gets everyone's");
    assert.equal(credits.historyOf(Boss, annOwn, ""), annOwn, "the page of one user is about that user");
    assert.equal(credits.historyOf(Boss, own, "mine"), own);
    assert.equal(credits.historyOf(Boss, own, ""), null);
    const rows = await credits.allTransactions(null, all), lines = await db.$count(t.linkCredits);
    assert.equal(rows.length, lines);
    assert.equal((await credits.listTransactions(null, { ...all, page: 1 })).total, lines);
    // every paid order for credits has its line, under the name of who bought it
    for (const x of await db.select().from(t.creditOrders).where(and(eq(t.creditOrders.status, "paid"), eq(t.creditOrders.kind, "buy")))) {
      const line = rows.find((r) => r.accountId === x.accountId && r.unit === x.unit && r.kind === "purchase" && r.amount === x.amount);
      if (x.stripeSession) assert.ok(line && credits.holderOf(line) === x.userId, `${x.amount} ${x.unit}`);
    }
    for (const id of [R, B, teammate]) for (const unit of all.units) { const last = rows.find((r) => r.accountId === id && r.unit === unit); if (last) assert.equal(last.balance, (await acc.balances(id))[unit].left, "each balance is that of its user"); }
    const buyers = new Set((await orders.listOrders(null, 1000)).map((x) => x.buyer));
    assert.ok(buyers.has(ann) && buyers.has(ben) && buyers.has(cat));
  });
  await check("the top bar: bought credits show without their tool too, free ones do not", async () => {
    const few = { ...Ann, tools: ["link_building"] }, x = await credits.topBalances(few), dan = await credits.topBalances({ ...Dan, tools: ["link_building"] });
    assert.deepEqual([x?.waiting, x?.audit?.left, x?.grid?.left], [["audit", "grid"], (await acc.balances(R)).audit.left, (await acc.balances(R)).grid.left]);
    assert.deepEqual([dan?.waiting, dan?.audit, dan?.grid], [[], null, null]);
    await orders.givePackage(Boss, await acc.accountOf(Dan.id), (await getSettings()).linkCreditPlan.packages[0].id, 1);
    assert.deepEqual((await credits.topBalances({ ...Dan, tools: ["link_building"] }))?.waiting, ["audit", "grid"], "those of a package show too");
    await orders.takePackage(Boss, await acc.accountOf(Dan.id));
    assert.deepEqual((await credits.topBalances(Ann))?.waiting, []);
  });
  await check("the monthly grid credits of admins: a new limit counts for this month, 0 is no limit", async () => {
    const mine = await acc.accountOf(boss);
    await acc.saveStaffGrid(0);
    assert.deepEqual([(await acc.balances(HOUSE)).grid.left, (await acc.balances(mine)).grid.left, (await acc.balances(teammate)).grid.left], [null, null, 250]);
    await grid.spend(500, { id: running, name: "Shop", ownerId: boss });
    await acc.saveStaffGrid(2000);
    assert.deepEqual([(await acc.balances(HOUSE)).grid.month, (await acc.balances(mine)).grid.month], [2000, 2000]);
    await grid.spend(500, { id: running, name: "Shop", ownerId: boss });
    await acc.saveStaffGrid(1500);
    assert.deepEqual([(await acc.balances(HOUSE)).grid.month, (await acc.balances(mine)).grid.month], [1500, 1000]);
    assert.equal((await getSettings()).gridMonthlyCredits, 1500);
  });
  await check("paid, but never came back from Stripe's page: opening the Credits page records it, once", async () => {
    await orders.startOrder(Ben, "grid", 5000, "", "/credits");
    const { order } = pay(), before = (await now(teammate)).grid[1];
    await orders.checkOpenOrders(R);
    assert.equal((await orderOf(order)).status, "created", "the page of someone else asks only about theirs");
    await Promise.all([orders.checkOpenOrders(teammate), orders.checkOpenOrders(null)]);
    assert.deepEqual([(await orderOf(order)).status, (await now(teammate)).grid[1]], ["paid", before + 5000]);
  });
  await check("a key of another Stripe account: saved cards are forgotten and the top-up stops", async () => {
    assert.equal(await orders.testCard("sk_test_other"), true, "this one still knows a card");
    cards.clear();
    assert.equal(await orders.testCard("sk_test_other"), false);
    await orders.forgetCards();
    const x = await account(R);
    assert.deepEqual([x.card, x.customer, x.auto.on], [null, null, false]);
  });
  await check("no balance is ever below zero", async () => {
    assert.deepEqual(await db.select({ id: t.linkCredits.accountId, n: sql`sum(${t.linkCredits.amount})` }).from(t.linkCredits).groupBy(t.linkCredits.accountId, t.linkCredits.unit, t.linkCredits.pool).having(sql`sum(${t.linkCredits.amount}) < 0`), []);
  });
} finally {
  await pool().end();
  await main.query(`drop database if exists ${NAME} with (force)`);
  await main.end();
}
console.log(process.exitCode ? "\nSome checks failed." : `\nAll ${passed} checks passed.`);
process.exit();
