// Grid credits: one per search (one point, one keyword). A monthly limit for the whole workspace, set by an admin, and
// grid credits that were bought or added on the Credits page: those are used once the month's are gone, and never expire.
import { and, eq, gte, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import { getSettings } from "@/lib/settings";
import { creditBalance, lockCredits } from "@/lib/link-building/store";

const month = (d = new Date()) => d.toISOString().slice(0, 7);
const start = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const c = t.linkCredits, extraUse = and(eq(c.unit, "grid"), eq(c.kind, "usage"));

export type Credits = { used: number; /** 0 = no limit */ limit: number; left: number | null; /** of `left`: bought or added, not of this month */ extra: number; /** first day of next month (UTC) */ resets: Date };

export async function credits(tx: Executor = db): Promise<Credits> {
  const now = new Date();
  const [row] = await tx.select().from(t.gridUsage).where(eq(t.gridUsage.month, month(now)));
  const s = await getSettings(tx), extra = await creditBalance(tx, "grid");
  const [{ paid }] = await tx.select({ paid: sql<number>`-coalesce(sum(${c.amount}), 0)`.mapWith(Number) }).from(c).where(and(extraUse, gte(c.createdAt, start(now))));
  const used = row?.used ?? 0, limit = Math.max(0, s.gridMonthlyCredits);
  return { used, limit, extra, left: limit ? Math.max(0, limit - (used - paid)) + extra : null, resets: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)) };
}

/** `scan`: whose searches these are; its use of bought credits is one line in the transactions. */
export async function spend(n: number, scan: { id: string; name: string; ownerId: string | null }) {
  if (n <= 0) return;
  await db.transaction(async (tx) => {
    await lockCredits(tx);
    const { left, extra } = await credits(tx), over = left === null ? 0 : Math.min(extra, Math.max(0, n - (left - extra)));
    await tx.insert(t.gridUsage).values({ month: month(), used: n }).onConflictDoUpdate({ target: t.gridUsage.month, set: { used: sql`${t.gridUsage.used} + ${n}` } });
    if (!over) return;
    const [line] = await tx.update(c).set({ amount: sql`${c.amount} - ${over}` }).where(and(extraUse, eq(c.ref, scan.id), gte(c.createdAt, start()))).returning({ id: c.id });
    if (!line) await tx.insert(c).values({ unit: "grid", kind: "usage", amount: -over, note: `Map scan of ${scan.name}`.slice(0, 300), ref: scan.id, ownerId: scan.ownerId, userId: scan.ownerId });
  });
}
