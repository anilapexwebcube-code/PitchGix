// The Credits page: transactions, who used what, and the credits users ask for. The balance itself belongs to the whole
// team (store.ts); a member sees only their own use of it, and what was added for everyone of the kinds their tools use.
import "server-only";
import { and, count, desc, eq, gte, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import type { LinkCreditKind } from "@/db/schema";
import { audit } from "@/lib/audit-log";
import { credits as gridCredits } from "@/lib/gmb/grid/credits";
import { adminIds, notify } from "@/lib/notify";
import { isAdmin, isUuid, owned } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { MAX_NOTE, MAX_WAITING, countOf, quote, unitsFor, type CreditUnit } from "./credit-plan";
import { LinkError, adminOnly, creditBalance, moveCredits, type Actor } from "./store";

export const CREDITS_PATH = "/credits";
export const PER_PAGE = 25;
const ADDED: LinkCreditKind[] = ["topup", "purchase", "bonus", "auto", "removal"], USED: LinkCreditKind[] = ["usage", "refund"];
export type Show = "all" | "added" | "used";
export const readShow = (x: unknown): Show => (x === "added" || x === "used" ? x : "all");
const c = t.linkCredits;

/** The transactions someone may read. `by`: for an admin who looks at one user. `units`: the kinds of credit a member's tools use. */
const readable = (user: Actor, by: string, units: CreditUnit[]): SQL | undefined =>
  isAdmin(user) ? (by ? eq(c.ownerId, by) : undefined) : or(eq(c.ownerId, user.id), and(inArray(c.kind, ADDED), inArray(c.unit, units)));

/** Credits added for the team, and used: by everyone for an admin, by their own campaigns for a member. Credits that came back are not counted as used. */
export async function creditTotals(user: Actor) {
  const mine = isAdmin(user) ? sql`true` : sql`${c.ownerId} = ${user.id}`, sumOf = (kinds: LinkCreditKind[], and = sql`true`) => sql<number>`coalesce(sum(${c.amount}) filter (where ${inArray(c.kind, kinds)} and ${and}), 0)`.mapWith(Number);
  const [r] = await db.select({ added: sumOf(ADDED), used: sumOf(USED, mine) }).from(c).where(eq(c.unit, "link"));
  return { added: r.added, used: r.used ? -r.used : 0 };
}
/** Credits that campaigns sent for approval will need once an admin starts them. */
export async function creditsWaiting(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`coalesce(sum(${t.linkCampaigns.credits}), 0)`.mapWith(Number) }).from(t.linkCampaigns).where(inArray(t.linkCampaigns.status, ["submitted", "review", "approved"]));
  return r.n;
}

/** The balances behind the credits button in the top bar, each only for who has a tool that uses it. A grid balance is null without a limit. */
export type Balances = {
  link: { left: number; low: boolean; citation: number; niche: number; city: number } | null; audit: { left: number; used: boolean } | null; grid: { left: number | null } | null;
};
/** Null for someone without a tool that uses credits, and when it cannot be read: the button then stays away and the page still opens. */
export async function topBalances(user: { tools: readonly string[] }): Promise<Balances | null> {
  const units = unitsFor(user.tools);
  if (!units.length) return null;
  try {
    const [{ linkCreditPlan: plan, linkRates: r }, link, audits, grid] = await Promise.all([
      getSettings(), units.includes("link") ? creditBalance() : null, units.includes("audit") ? creditBalance(undefined, "audit") : null, units.includes("grid") ? gridCredits() : null,
    ]);
    return {
      link: link === null ? null : { left: link, low: link < plan.auto.below, citation: r.citation.credits, niche: r.niche.credits, city: r.city.credits },
      audit: audits === null ? null : { left: audits, used: plan.chargeAudits }, grid: grid && { left: grid.left },
    };
  } catch (e) {
    console.error("[credits] top bar", e);
    return null;
  }
}

export type Transaction = { id: number; unit: CreditUnit; kind: LinkCreditKind; amount: number; note: string; balance: number; createdAt: Date; campaignId: string | null; ownerId: string | null; userId: string | null };
/** Newest first. `balance`: what the team had of that kind of credit right after it. */
export async function listTransactions(user: Actor, { show, by, page, units }: { show: Show; by: string; page: number; units: CreditUnit[] }): Promise<{ rows: Transaction[]; total: number; page: number }> {
  const where = and(readable(user, by, units), show === "all" ? undefined : inArray(c.kind, show === "added" ? ADDED : USED));
  const total = await db.$count(c, where), at = Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / PER_PAGE)));
  // every transaction counts in the balance, also those the viewer does not see
  const run = db.select({ id: c.id, balance: sql<number>`sum(${c.amount}) over (partition by ${c.unit} order by ${c.id})`.mapWith(Number).as("balance") }).from(c).as("run");
  const rows = await db.select({ id: c.id, unit: c.unit, kind: c.kind, amount: c.amount, note: c.note, balance: run.balance, createdAt: c.createdAt, campaignId: c.campaignId, ownerId: c.ownerId, userId: c.userId })
    .from(c).innerJoin(run, eq(run.id, c.id)).where(where).orderBy(desc(c.id)).limit(PER_PAGE).offset((at - 1) * PER_PAGE);
  return { rows, total, page: at };
}

/** Whose use of credits: an admin's pick, everyone's, or a member's own. */
const usedBy = (user: Actor, by: string) => (by && isAdmin(user) ? eq(c.ownerId, by) : owned(user, c.ownerId));
/** Credits used on each of the last days, today last. */
export async function dailyUse(user: Actor, by: string, days: number, timezone: string): Promise<{ day: string; value: number }[]> {
  const day = sql<string>`to_char(${c.createdAt} at time zone ${timezone}::text, 'YYYY-MM-DD')`;
  const rows = await db.select({ day, n: sql<number>`-sum(${c.amount})`.mapWith(Number) }).from(c)
    .where(and(eq(c.unit, "link"), eq(c.kind, "usage"), usedBy(user, by), gte(c.createdAt, new Date(Date.now() - (days + 1) * 86_400_000)))).groupBy(sql`1`);
  const used = new Map(rows.map((r) => [r.day, r.n])), today = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: timezone })}T00:00:00Z`).getTime();
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(today - (days - 1 - i) * 86_400_000);
    return { day: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), value: used.get(d.toISOString().slice(0, 10)) ?? 0 };
  });
}
export type CampaignUse = { id: string | null; name: string | null; status: string | null; used: number; ownerId: string | null };
/** The campaigns that used the most credits, less what came back. Campaigns that were deleted are one line (no id). */
export async function useByCampaign(user: Actor, by: string, limit: number): Promise<{ rows: CampaignUse[]; more: number }> {
  const used = sql<number>`-sum(${c.amount})`.mapWith(Number), k = t.linkCampaigns;
  const rows = await db.select({ id: k.id, name: k.name, status: k.status, ownerId: k.ownerId, used }).from(c).leftJoin(k, eq(k.id, c.campaignId))
    .where(and(eq(c.unit, "link"), inArray(c.kind, USED), usedBy(user, by))).groupBy(k.id).having(sql`sum(${c.amount}) <> 0`).orderBy(sql`sum(${c.amount})`);
  return { rows: rows.slice(0, limit), more: Math.max(0, rows.length - limit) };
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
  const plan = (await getSettings()).linkCreditPlan;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`link_credit_asks:${user.id}`}))`);
    const [{ open }] = await tx.select({ open: count() }).from(a).where(and(eq(a.userId, user.id), eq(a.status, "pending")));
    if (open >= MAX_WAITING) throw new LinkError(`You already have ${MAX_WAITING} requests waiting. Cancel one, or wait for an answer.`, 409);
    await tx.insert(a).values({ userId: user.id, unit, amount, price: quote(plan, amount, unit)?.total ?? null, currency: plan.currency, note: note.slice(0, MAX_NOTE) });
  });
  await audit(user.id, "link.credits_ask", { amount, unit });
  await notify(await adminIds(), { kind: "link_campaign", title: `${user.name} asks for ${countOf(amount, unit)}`, body: note, href: CREDITS_PATH });
}
export async function cancelAsk(user: Actor, id: string) {
  const [r] = isUuid(id) ? await db.update(a).set({ status: "cancelled", decidedAt: new Date() }).where(and(eq(a.id, id), eq(a.userId, user.id), eq(a.status, "pending"))).returning({ amount: a.amount, unit: a.unit }) : [];
  if (!r) throw new LinkError("This request was already answered. Reload the page.", 409);
  await audit(user.id, "link.credits_cancel", { amount: r.amount, unit: r.unit });
}
/** Approving adds the credits to the team's balance at once. */
export async function answerAsk(user: Actor, id: string, approve: boolean, reason = "") {
  adminOnly(user);
  if (!approve && !reason) throw new LinkError("Enter the reason. The user reads it.", 400);
  const ask = await db.transaction(async (tx) => {
    const [r] = isUuid(id) ? await tx.select().from(a).where(eq(a.id, id)).for("update") : [];
    if (r?.status !== "pending") throw new LinkError("This request was already answered or cancelled. Reload the page.", 409);
    if (approve) await moveCredits(tx, r.amount, "Credit request approved", user.id, undefined, r.userId, r.unit);
    await tx.update(a).set({ status: approve ? "approved" : "declined", reason: approve ? "" : reason.slice(0, MAX_NOTE), decidedBy: user.id, decidedAt: new Date() }).where(eq(a.id, id));
    return r;
  });
  await audit(user.id, approve ? "link.credits" : "link.credits_decline", { amount: ask.amount, unit: ask.unit, request: id });
  await notify([ask.userId], { kind: "link_campaign", title: approve ? `${countOf(ask.amount, ask.unit)} added to the team's balance` : `Your request for ${countOf(ask.amount, ask.unit)} was declined`, body: approve ? "An admin approved your request." : reason, href: CREDITS_PATH });
  return ask;
}
