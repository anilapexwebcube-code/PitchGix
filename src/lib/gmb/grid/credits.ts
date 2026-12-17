// Grid credits: one per search (one point, one keyword). A monthly limit for the whole workspace, set by an admin.
import { eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { getSettings } from "@/lib/settings";

const month = (d = new Date()) => d.toISOString().slice(0, 7);

export type Credits = { used: number; /** 0 = no limit */ limit: number; left: number | null; /** first day of next month (UTC) */ resets: Date };

export async function credits(): Promise<Credits> {
  const now = new Date();
  const [[row], s] = await Promise.all([db.select().from(t.gridUsage).where(eq(t.gridUsage.month, month(now))), getSettings()]);
  const used = row?.used ?? 0, limit = Math.max(0, s.gridMonthlyCredits);
  return { used, limit, left: limit ? Math.max(0, limit - used) : null, resets: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)) };
}

export async function spend(n: number) {
  if (n > 0) await db.insert(t.gridUsage).values({ month: month(), used: n }).onConflictDoUpdate({ target: t.gridUsage.month, set: { used: sql`${t.gridUsage.used} + ${n}` } });
}
