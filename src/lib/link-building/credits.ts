// The Credits page: the transactions of one account, who used what, and the credits users ask for. A member sees the
// balance of their team and their own use of it; whoever set up the payments, and an admin, sees everyone's.
import "server-only";
import { and, count, desc, eq, gte, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import type { LinkCreditKind } from "@/db/schema";
import { audit } from "@/lib/audit-log";
import { adminIds, notify } from "@/lib/notify";
import { isAdmin, isUuid, owned } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { CREDITS_PATH, HOUSE, LinkError, accountOf, active, addTo, balances, getAccount, type Account } from "./credit-accounts";
import { MAX_NOTE, MAX_WAITING, NO_AUTO, UNIT_KEYS, countOf, quote, unitsFor, type CreditUnit } from "./credit-plan";
import { adminOnly, type Actor } from "./store";

export { CREDITS_PATH };
export const PER_PAGE = 25;
const USED: LinkCreditKind[] = ["usage", "refund"];
export type Show = "all" | "added" | "used";
export const readShow = (x: unknown): Show => (x === "added" || x === "used" ? x : "all");
const c = t.linkCredits, acc = t.creditAccounts;

/** May change what the account pays for, and see everyone's use: an admin, and who set up the payments. Until someone has, anyone in the team can. */
export const mayPay = (user: Actor, x: Pick<Account, "payerId">) => isAdmin(user) || !x.payerId || x.payerId === user.id;
export const seesAll = (user: Actor, x: Pick<Account, "payerId">) => isAdmin(user) || x.payerId === user.id;

/** Whose credits a page is about: the user's own, or for an admin those of one user (`by`) or of the account in the address. */
export async function pickAccount(user: Actor, account: string, by: string): Promise<Account> {
  const [picked] = isAdmin(user) && !by && isUuid(account) ? await db.select({ id: acc.id }).from(acc).where(eq(acc.id, account)) : [];
  return getAccount(picked?.id ?? (await accountOf(isAdmin(user) && by ? by : user.id)));
}

/** The transactions someone may read: in their own team, what was added for everyone, and their own use. */
const readable = (user: Actor, x: Account, by: string, units: CreditUnit[]): SQL | undefined => and(
  eq(c.accountId, x.id), inArray(c.unit, units), seesAll(user, x) ? undefined : or(eq(c.ownerId, user.id), sql`${c.kind} not in ('usage', 'refund')`), by ? eq(c.ownerId, by) : undefined);

/** The balances behind the credits button in the top bar, each only for who has a tool that uses it. A grid balance is null without a limit. */
export type Balances = {
  link: { left: number; low: boolean; citation: number; niche: number; city: number } | null; audit: { left: number; used: boolean } | null; grid: { left: number | null } | null; package: string;
  /** monthly packages are offered */
  packages: boolean;
};
/** Null for someone without a tool that uses credits, or without a team, and when it cannot be read: the button then stays away and the page still opens. */
export async function topBalances(user: { id: string; tools: readonly string[] }): Promise<Balances | null> {
  const units = unitsFor(user.tools);
  if (!units.length) return null;
  try {
    const x = await getAccount(await accountOf(user.id)), [{ linkCreditPlan: plan, linkRates: r }, now] = await Promise.all([getSettings(), balances(x.id)]), link = now.link.left ?? 0;
    return {
      link: units.includes("link") ? { left: link, low: link < x.auto.below, citation: r.citation.credits, niche: r.niche.credits, city: r.city.credits } : null,
      audit: units.includes("audit") ? { left: now.audit.left ?? 0, used: plan.chargeAudits } : null, grid: units.includes("grid") ? { left: now.grid.left } : null, package: active(x) ? x.package!.name : "", packages: plan.packages.length > 0,
    };
  } catch (e) {
    if (!(e instanceof LinkError)) console.error("[credits] top bar", e);
    return null;
  }
}

export type Transaction = { id: number; unit: CreditUnit; pool: "month" | "pack"; kind: LinkCreditKind; amount: number; note: string; balance: number; createdAt: Date; campaignId: string | null; ownerId: string | null; userId: string | null };
type Filter = { show: Show; by: string; units: CreditUnit[] };
const filtered = (user: Actor, x: Account, { show, by, units }: Filter) => and(readable(user, x, by, units), show === "all" ? undefined : show === "used" ? inArray(c.kind, USED) : sql`${c.kind} not in ('usage', 'refund')`);
async function rowsOf(x: Account, where: SQL | undefined, limit: number, offset: number): Promise<Transaction[]> {
  // every transaction counts in the balance, also those the viewer does not see
  const run = db.select({ id: c.id, balance: sql<number>`sum(${c.amount}) over (partition by ${c.unit} order by ${c.id})`.mapWith(Number).as("balance") }).from(c).where(eq(c.accountId, x.id)).as("run");
  return db.select({ id: c.id, unit: c.unit, pool: c.pool, kind: c.kind, amount: c.amount, note: c.note, balance: run.balance, createdAt: c.createdAt, campaignId: c.campaignId, ownerId: c.ownerId, userId: c.userId })
    .from(c).innerJoin(run, eq(run.id, c.id)).where(where).orderBy(desc(c.id)).limit(limit).offset(offset);
}
/** Newest first. `balance`: what the team had of that kind of credit right after it. */
export async function listTransactions(user: Actor, x: Account, { page, ...filter }: Filter & { page: number }): Promise<{ rows: Transaction[]; total: number; page: number }> {
  const where = filtered(user, x, filter), total = await db.$count(c, where), at = Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / PER_PAGE)));
  return { rows: await rowsOf(x, where, PER_PAGE, (at - 1) * PER_PAGE), total, page: at };
}
/** For the CSV file. */
export const allTransactions = (user: Actor, x: Account, filter: Filter) => rowsOf(x, filtered(user, x, filter), 20_000, 0);

/** Whose use of credits: everyone's, a pick, or a member's own. */
const usedBy = (user: Actor, x: Account, by: string) => and(eq(c.accountId, x.id), seesAll(user, x) ? (by ? eq(c.ownerId, by) : undefined) : eq(c.ownerId, user.id));
/** Credits of one kind used on each of the last days, today last. */
export async function dailyUse(user: Actor, x: Account, unit: CreditUnit, by: string, days: number, timezone: string): Promise<{ day: string; value: number }[]> {
  const day = sql<string>`to_char(${c.createdAt} at time zone ${timezone}::text, 'YYYY-MM-DD')`;
  const rows = await db.select({ day, n: sql<number>`-sum(${c.amount})`.mapWith(Number) }).from(c)
    .where(and(eq(c.unit, unit), eq(c.kind, "usage"), usedBy(user, x, by), gte(c.createdAt, new Date(Date.now() - (days + 1) * 86_400_000)))).groupBy(sql`1`);
  const used = new Map(rows.map((r) => [r.day, r.n])), today = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: timezone })}T00:00:00Z`).getTime();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(today - (days - 1 - i) * 86_400_000);
    return { day: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), value: used.get(d.toISOString().slice(0, 10)) ?? 0 };
  });
}
export type CampaignUse = { id: string | null; name: string | null; status: string | null; used: number; ownerId: string | null };
/** The campaigns that used the most credits, less what came back. Campaigns that were deleted are one line (no id). */
export async function useByCampaign(user: Actor, x: Account, by: string, limit: number): Promise<{ rows: CampaignUse[]; more: number }> {
  const used = sql<number>`-sum(${c.amount})`.mapWith(Number), k = t.linkCampaigns;
  const rows = await db.select({ id: k.id, name: k.name, status: k.status, ownerId: k.ownerId, used }).from(c).leftJoin(k, eq(k.id, c.campaignId))
    .where(and(eq(c.unit, "link"), inArray(c.kind, USED), usedBy(user, x, by))).groupBy(k.id).having(sql`sum(${c.amount}) <> 0`).orderBy(sql`sum(${c.amount})`);
  return { rows: rows.slice(0, limit), more: Math.max(0, rows.length - limit) };
}
export type MemberUse = Record<CreditUnit, number> & { id: string | null; name: string };
/** What each person used in the last `days`, most links first. Only for who sees everyone's use. */
export async function useByMember(user: Actor, x: Account, days: number): Promise<MemberUse[]> {
  if (!seesAll(user, x)) return [];
  const u = t.users, of = (unit: CreditUnit) => sql<number>`coalesce(-sum(${c.amount}) filter (where ${c.unit} = ${unit}), 0)`.mapWith(Number);
  const rows = await db.select({ id: u.id, name: u.name, link: of("link"), audit: of("audit"), grid: of("grid") }).from(c).leftJoin(u, eq(u.id, c.ownerId))
    .where(and(eq(c.accountId, x.id), inArray(c.kind, USED), gte(c.createdAt, sql`now() - make_interval(days => ${days})`))).groupBy(u.id, u.name);
  return rows.map((r) => ({ ...r, name: r.name ?? "Removed users" })).filter((r) => UNIT_KEYS.some((k) => r[k])).sort((a, b) => b.link - a.link || b.audit - a.audit || b.grid - a.grid);
}

/** Every account, for an admin: the workspace's own, and one for each team. Months that are over are turned first, a few at a time. */
export type AccountRow = { account: Account; name: string; members: number; left: Record<CreditUnit, number> };
export async function listAccounts(user: Actor): Promise<AccountRow[]> {
  adminOnly(user);
  const teams = await db.select({ id: t.teams.id }).from(t.teams), theirs = or(eq(acc.id, HOUSE), isNotNull(acc.teamId));
  if (teams.length) await db.insert(acc).values(teams.map((x) => ({ teamId: x.id, auto: NO_AUTO }))).onConflictDoNothing();
  for (const x of await db.select({ id: acc.id, end: acc.periodEnd }).from(acc).where(theirs)) if (x.end <= new Date()) await getAccount(x.id);
  const sums = await db.select({ id: c.accountId, unit: c.unit, n: sql<number>`sum(${c.amount})`.mapWith(Number) }).from(c).groupBy(c.accountId, c.unit);
  const rows = await db.select({ account: acc, name: t.teams.name, members: sql<number>`(select count(*)::int from ${t.users} where ${t.users.teamId} = ${acc.teamId} and ${t.users.active})` }).from(acc).leftJoin(t.teams, eq(t.teams.id, acc.teamId)).where(theirs);
  return rows.map((r) => ({ account: r.account, name: r.name ?? "Workspace", members: r.members, left: Object.fromEntries(UNIT_KEYS.map((u) => [u, sums.find((s) => s.id === r.account.id && s.unit === u)?.n ?? 0])) as Record<CreditUnit, number> }))
    .sort((a, b) => Number(b.account.id === HOUSE) - Number(a.account.id === HOUSE) || a.name.localeCompare(b.name));
}
export async function accountName(x: Account): Promise<string> {
  if (x.id === HOUSE) return "Workspace";
  const [team] = x.teamId ? await db.select({ name: t.teams.name }).from(t.teams).where(eq(t.teams.id, x.teamId)) : [];
  return team?.name ?? "A deleted team";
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
/** Asks the admins for credits for the user's team. The price is the one of this moment, read here and never taken from the page. */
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
/** Approving adds the credits to the balance of the user's team at once. */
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
  await notify([ask.userId], { kind: "link_campaign", title: approve ? `${countOf(ask.amount, ask.unit)} added to your team's balance` : `Your request for ${countOf(ask.amount, ask.unit)} was declined`, body: approve ? "An admin approved your request." : reason, href: CREDITS_PATH });
  return ask;
}
