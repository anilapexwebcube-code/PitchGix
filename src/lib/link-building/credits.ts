// The Credits page: the transactions of one account, what used its credits, and the credits users ask for. Everyone sees
// their own account and no other; an admin can open anyone's, and reads the transactions of all of them in one list.
import "server-only";
import { and, count, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import type { LinkCreditKind } from "@/db/schema";
import { audit } from "@/lib/audit-log";
import { countUpTo } from "@/lib/count";
import { adminIds, notify } from "@/lib/notify";
import { REMOVED_USER } from "@/lib/owners";
import { isAdmin, isUuid, owned } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { CREDITS_PATH, HOUSE, LinkError, accountOf, active, addTo, balances, getAccount, type Account } from "./credit-accounts";
import { MAX_NOTE, MAX_WAITING, NO_AUTO, UNIT_KEYS, countOf, getWord, quote, unitsFor, type CreditUnit } from "./credit-plan";
import { adminOnly, type Actor } from "./store";

export { CREDITS_PATH };
export const PER_PAGE = 25;
const USED: LinkCreditKind[] = ["usage", "refund"];
export type Show = "all" | "added" | "used";
export const readShow = (x: unknown): Show => (x === "added" || x === "used" ? x : "all");
const c = t.linkCredits, acc = t.creditAccounts;

/** Whose credits a page is about: the user's own, or for an admin those of the account in the address. What is below reads one account, and this is the only way to it. */
export async function pickAccount(user: Actor, account: string): Promise<Account> {
  const [picked] = isAdmin(user) && isUuid(account) ? await db.select({ id: acc.id }).from(acc).where(eq(acc.id, account)) : [];
  return getAccount(picked?.id ?? (await accountOf(user.id)));
}

/** Whose transactions a page lists: null = those of every user, which an admin gets on their own page unless they ask for theirs (`who` = "mine"). Anyone else gets the account of the page. */
export const historyOf = (user: Actor, x: Account, who: unknown): Account | null => (isAdmin(user) && x.userId === user.id && who !== "mine" ? null : x);

/** The balances behind the credits button in the top bar, each for who has a tool that uses it, or bought some. A grid balance is null without a limit. */
export type Balances = {
  link: { left: number; low: boolean; citation: number; niche: number; city: number } | null; audit: { left: number; used: boolean } | null; grid: { left: number | null } | null; package: string;
  /** bought, also with a package, but the user has no tool that uses them yet */
  waiting: CreditUnit[];
  /** monthly packages are offered */
  packages: boolean;
  /** the words of the link to more credits */
  get: string;
};
/** Null for someone without a tool that uses credits, and when it cannot be read: the button then stays away and the page still opens. */
export async function topBalances(user: { id: string; role: string; tools: readonly string[] }): Promise<Balances | null> {
  const units = unitsFor(user.tools);
  if (!units.length) return null;
  try {
    const x = await getAccount(await accountOf(user.id)), [{ linkCreditPlan: plan, linkRates: r, stripeKeyEnc }, now] = await Promise.all([getSettings(), balances(x.id)]), link = now.link.left ?? 0;
    // the free grid credits of the month alone do not show without the tool
    const waiting = UNIT_KEYS.filter((u) => !units.includes(u) && (now[u].extra > 0 || (active(x) && x.package![u] > 0))), shows = (u: CreditUnit) => units.includes(u) || waiting.includes(u);
    return {
      waiting, link: shows("link") ? { left: link, low: units.includes("link") && link < x.auto.below, citation: r.citation.credits, niche: r.niche.credits, city: r.city.credits } : null,
      audit: shows("audit") ? { left: now.audit.left ?? 0, used: plan.chargeAudits } : null, grid: shows("grid") ? { left: now.grid.left } : null, package: active(x) ? x.package!.name : "", packages: plan.packages.length > 0,
      get: getWord(plan, units, !!stripeKeyEnc, user.role === "admin"),
    };
  } catch (e) {
    console.error("[credits] top bar", e);
    return null;
  }
}

export type Transaction = { id: number; unit: CreditUnit; pool: "month" | "pack"; kind: LinkCreditKind; amount: number; note: string; balance: number; createdAt: Date; campaignId: string | null; ownerId: string | null; userId: string | null; accountId: string; /** whose credits they are; null for the workspace, and for a removed user */ holder: string | null };
type Filter = { show: Show; units: CreditUnit[] };
const filtered = (x: Account | null, { show, units }: Filter) => and(x ? eq(c.accountId, x.id) : undefined, inArray(c.unit, units), show === "all" ? undefined : show === "used" ? inArray(c.kind, USED) : sql`${c.kind} not in ('usage', 'refund')`);
async function rowsOf(where: SQL | undefined, limit: number, offset: number): Promise<Transaction[]> {
  const shown = db.select({ id: c.id, accountId: c.accountId }).from(c).where(where).orderBy(desc(c.id)).limit(limit).offset(offset).as("shown");
  // every transaction of these accounts counts in the balance, also those that are not shown
  const run = db.select({ id: c.id, balance: sql<number>`sum(${c.amount}) over (partition by ${c.accountId}, ${c.unit} order by ${c.id})`.mapWith(Number).as("balance") }).from(c).where(inArray(c.accountId, db.select({ id: shown.accountId }).from(shown))).as("run");
  return db.select({ id: c.id, unit: c.unit, pool: c.pool, kind: c.kind, amount: c.amount, note: c.note, balance: run.balance, createdAt: c.createdAt, campaignId: c.campaignId, ownerId: c.ownerId, userId: c.userId, accountId: c.accountId, holder: acc.userId })
    .from(shown).innerJoin(c, eq(c.id, shown.id)).innerJoin(run, eq(run.id, c.id)).innerJoin(acc, eq(acc.id, c.accountId)).orderBy(desc(c.id));
}
/** Newest first; `x` as historyOf() gives it. `balance`: what its account had of that kind of credit right after it. */
export async function listTransactions(x: Account | null, { page, ...filter }: Filter & { page: number }): Promise<{ rows: Transaction[]; total: number; page: number }> {
  const where = filtered(x, filter), total = await db.$count(c, where), at = Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / PER_PAGE)));
  return { rows: await rowsOf(where, PER_PAGE, (at - 1) * PER_PAGE), total, page: at };
}
/** For the CSV file. */
export const allTransactions = (x: Account | null, filter: Filter) => rowsOf(filtered(x, filter), 20_000, 0);
/** Whose line it is, for an admin: who the credits belong to. */
export const holderOf = (r: Transaction) => r.ownerId ?? r.holder;

/** Credits of one kind used on each of the last days, today last. */
export async function dailyUse(x: Account, unit: CreditUnit, days: number, timezone: string): Promise<{ day: string; value: number }[]> {
  const day = sql<string>`to_char(${c.createdAt} at time zone ${timezone}::text, 'YYYY-MM-DD')`;
  const rows = await db.select({ day, n: sql<number>`-sum(${c.amount})`.mapWith(Number) }).from(c)
    .where(and(eq(c.unit, unit), eq(c.kind, "usage"), eq(c.accountId, x.id), gte(c.createdAt, new Date(Date.now() - (days + 1) * 86_400_000)))).groupBy(sql`1`);
  const used = new Map(rows.map((r) => [r.day, r.n])), today = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: timezone })}T00:00:00Z`).getTime();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(today - (days - 1 - i) * 86_400_000);
    return { day: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), value: used.get(d.toISOString().slice(0, 10)) ?? 0 };
  });
}
export type CampaignUse = { id: string | null; name: string | null; status: string | null; used: number; ownerId: string | null };
/** The campaigns that used the most credits, less what came back. Campaigns that were deleted are one line (no id). */
export async function useByCampaign(x: Account, limit: number): Promise<{ rows: CampaignUse[]; more: number }> {
  const used = sql<number>`-sum(${c.amount})`.mapWith(Number), k = t.linkCampaigns;
  const rows = await db.select({ id: k.id, name: k.name, status: k.status, ownerId: k.ownerId, used }).from(c).leftJoin(k, eq(k.id, c.campaignId))
    .where(and(eq(c.unit, "link"), inArray(c.kind, USED), eq(c.accountId, x.id))).groupBy(k.id).having(sql`sum(${c.amount}) < 0`).orderBy(sql`sum(${c.amount})`);
  return { rows: rows.slice(0, limit), more: Math.max(0, rows.length - limit) };
}

/** `user`: null for the workspace's own account. */
export type AccountRow = { account: Account; user: { id: string; name: string; email: string; role: "admin" | "member"; active: boolean; team: string | null } | null; left: Record<CreditUnit, number> };
/** One page of the users with their credits, for an admin, by name. The first page starts with the workspace's own account. Months that are over are turned first. */
export async function listAccounts(viewer: Actor, { q = "", page = 1 }: { q?: string; page?: number } = {}): Promise<{ rows: AccountRow[]; shown: number; total: number }> {
  adminOnly(viewer);
  const u = t.users, like = `%${q.replace(/[\\%_]/g, "\\$&")}%`, where = q ? or(ilike(u.name, like), ilike(u.email, like)) : undefined;
  const [people, total] = await Promise.all([
    db.select({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, team: t.teams.name }).from(u).leftJoin(t.teams, eq(t.teams.id, u.teamId)).where(where).orderBy(sql`lower(${u.name})`, u.id).limit(PER_PAGE).offset((page - 1) * PER_PAGE),
    countUpTo(u, where),
  ]);
  if (people.length) await db.insert(acc).values(people.map((x) => ({ userId: x.id, auto: NO_AUTO }))).onConflictDoNothing();
  const accounts: Account[] = [];
  for (const x of await db.select().from(acc).where(or(inArray(acc.userId, people.map((p) => p.id)), !q && page === 1 ? eq(acc.id, HOUSE) : undefined))) accounts.push(x.periodEnd <= new Date() ? await getAccount(x.id) : x);
  const sums = accounts.length ? await db.select({ id: c.accountId, unit: c.unit, n: sql<number>`sum(${c.amount})`.mapWith(Number) }).from(c).where(inArray(c.accountId, accounts.map((x) => x.id))).groupBy(c.accountId, c.unit) : [];
  const row = (account: Account | undefined, user: AccountRow["user"]): AccountRow[] => (account ? [{ account, user, left: Object.fromEntries(UNIT_KEYS.map((k) => [k, sums.find((s) => s.id === account.id && s.unit === k)?.n ?? 0])) as Record<CreditUnit, number> }] : []);
  return { rows: [...row(accounts.find((x) => x.id === HOUSE), null), ...people.flatMap((p) => row(accounts.find((x) => x.userId === p.id), p))], shown: people.length, total };
}
export async function accountName(x: Account): Promise<string> {
  if (x.id === HOUSE) return "the workspace";
  const [u] = x.userId ? await db.select({ name: t.users.name }).from(t.users).where(eq(t.users.id, x.userId)) : [];
  return u?.name ?? REMOVED_USER;
}

// ---------- Credits users ask for ----------
const a = t.linkCreditAsks;
export type Ask = typeof a.$inferSelect;
/** For a member their own, for an admin everyone's: those that wait first, then the latest answers. */
export async function listAsks(user: Actor, answered = 5): Promise<{ waiting: Ask[]; answered: Ask[] }> {
  const mine = owned(user, a.userId);
  const [waiting, done] = await Promise.all([
    db.select().from(a).where(and(mine, eq(a.status, "pending"))).orderBy(a.createdAt).limit(100),
    db.select().from(a).where(and(mine, inArray(a.status, isAdmin(user) ? ["approved", "declined"] : ["approved", "declined", "cancelled"]))).orderBy(desc(sql`coalesce(${a.decidedAt}, ${a.createdAt})`)).limit(answered),
  ]);
  return { waiting, answered: done };
}
/** Asks the admins for credits. The price is the one of this moment, read here and never taken from the page. */
export async function askCredits(user: Actor & { name: string }, amount: number, note: string, unit: CreditUnit = "link") {
  if (isAdmin(user)) throw new LinkError("You are an admin, so you can add the credits yourself.", 400);
  const plan = (await getSettings()).linkCreditPlan, accountId = await accountOf(user.id);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`link_credit_asks:${user.id}`}))`);
    const [{ open }] = await tx.select({ open: count() }).from(a).where(and(eq(a.userId, user.id), eq(a.status, "pending")));
    if (open >= MAX_WAITING) throw new LinkError(`You already have ${MAX_WAITING} requests waiting. Cancel one, or wait for an answer.`, 409);
    await tx.insert(a).values({ accountId, userId: user.id, unit, amount, price: quote(plan, amount, unit)?.total ?? null, currency: plan.currency, note: note.slice(0, MAX_NOTE) });
  });
  await audit(user.id, "link.credits_ask", { amount, unit });
  await notify(await adminIds(), { kind: "link_campaign", title: `${user.name} asks for ${countOf(amount, unit)}`, body: note, href: CREDITS_PATH });
}
export async function cancelAsk(user: Actor, id: string) {
  const [r] = isUuid(id) ? await db.update(a).set({ status: "cancelled", decidedAt: new Date() }).where(and(eq(a.id, id), eq(a.userId, user.id), eq(a.status, "pending"))).returning({ amount: a.amount, unit: a.unit }) : [];
  if (!r) throw new LinkError("This request was already answered. Reload the page.", 409);
  await audit(user.id, "link.credits_cancel", { amount: r.amount, unit: r.unit });
}
/** Approving adds the credits to the balance of who asked at once. */
export async function answerAsk(user: Actor, id: string, approve: boolean, reason = "") {
  adminOnly(user);
  if (!approve && !reason) throw new LinkError("Enter the reason. The user reads it.", 400);
  const ask = await db.transaction(async (tx) => {
    const [r] = isUuid(id) ? await tx.select().from(a).where(eq(a.id, id)).for("update") : [];
    if (r?.status !== "pending") throw new LinkError("This request was already answered or cancelled. Reload the page.", 409);
    if (approve) await addTo(tx, r.accountId, { unit: r.unit, kind: "topup", amount: r.amount, note: "Credit request approved", userId: user.id, ownerId: r.userId });
    await tx.update(a).set({ status: approve ? "approved" : "declined", reason: approve ? "" : reason.slice(0, MAX_NOTE), decidedBy: user.id, decidedAt: new Date() }).where(eq(a.id, id));
    return r;
  });
  await audit(user.id, approve ? "link.credits" : "link.credits_decline", { amount: ask.amount, unit: ask.unit, request: id });
  await notify([ask.userId], { kind: "link_campaign", title: approve ? `${countOf(ask.amount, ask.unit)} added to your balance` : `Your request for ${countOf(ask.amount, ask.unit)} was declined`, body: approve ? "An admin approved your request." : reason, href: CREDITS_PATH });
  return ask;
}
