// Grid credits: one per search (one point, one keyword), from the balance of the team whose user made the scan.
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import { HOUSE, LinkError, accountOf, getAccount, heldBalance, balances, spendCredits, usersOf } from "@/lib/link-building/credit-accounts";

/** The work cannot start because the credits do not cover it. */
export class NoCreditsError extends Error {}
/** Says that credits are missing in the way the audit tools expect. */
export async function noCredits<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (e) { throw e instanceof LinkError ? new NoCreditsError(e.message) : e; }
}

export type Credits = { /** null = no limit */ left: number | null; /** of `left`: ends with the month */ month: number; /** of `left`: bought or added, never ends */ extra: number; /** used since the month started */ used: number; /** when the next month starts */ resets: Date };

/** What someone's team has for map scans. */
export async function credits(ownerId: string | null): Promise<Credits> {
  const id = await noCredits(() => accountOf(ownerId)).catch((e) => { if (e instanceof NoCreditsError) return null; throw e; });
  if (!id) return { left: 0, month: 0, extra: 0, used: 0, resets: new Date() };
  const acc = await getAccount(id), c = t.linkCredits;
  const [{ grid }, [{ used }]] = await Promise.all([balances(id), db.select({ used: sql<number>`coalesce(-sum(${c.amount}), 0)`.mapWith(Number) }).from(c)
    .where(and(eq(c.accountId, id), eq(c.unit, "grid"), inArray(c.kind, ["usage", "refund"]), gte(c.createdAt, acc.periodStart)))]);
  return { ...grid, used, resets: acc.periodEnd };
}

/** Throws when a scan of `need` searches is too much. Searches that running scans of the same team have promised but not used yet count as gone. */
export async function holdForScan(tx: Executor, ownerId: string | null, need: number): Promise<void> {
  await noCredits(async () => {
    const id = await accountOf(ownerId, tx), { left } = await heldBalance(tx, id, "grid");
    if (left === null) return;
    // the workspace's own account also pays for scans of users who were removed
    const s = t.gridScans, team = await usersOf(id, tx), theirs = team.length ? inArray(s.createdBy, team) : sql`false`;
    const [w] = await tx.select({ n: sql<number>`coalesce(sum(jsonb_array_length(${s.config}->'points') - ${t.gridResults.done}), 0)::int` })
      .from(t.gridResults).innerJoin(s, eq(s.id, t.gridResults.scanId)).where(and(eq(s.status, "running"), id === HOUSE ? sql`(${theirs} or ${s.createdBy} is null)` : theirs));
    const free = Math.max(0, left - w.n);
    if (need > free) throw new NoCreditsError(`This scan needs ${need.toLocaleString("en")} grid credits and ${free.toLocaleString("en")} are left${w.n ? ", because other scans are still running" : ""}. Use fewer points or keywords, or get more grid credits on the Credits page.`);
  });
}

/** `scan`: whose searches these are. All of its searches in a month are one line in the transactions. */
export async function spend(n: number, scan: { id: string; name: string; ownerId: string | null }) {
  if (n <= 0) return;
  await db.transaction(async (tx) => spendCredits(tx, await accountOf(scan.ownerId, tx), { unit: "grid", amount: n, note: `Map scan of ${scan.name}`, ref: scan.id, ownerId: scan.ownerId, running: true }));
}
