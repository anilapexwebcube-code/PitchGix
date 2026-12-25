import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db";

/** Counting stops here: with millions of rows an exact number costs seconds and tells nobody anything. */
export const COUNT_CAP = 10_000;
/** "532", or "10,000+" for a count that stopped at the cap. */
export const countText = (n: number) => (n > COUNT_CAP ? `${COUNT_CAP.toLocaleString("en-US")}+` : n.toLocaleString("en-US"));

/** Matching rows, up to COUNT_CAP + 1. */
export async function countUpTo(table: PgTable, where: SQL | undefined): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(db.select({ one: sql`1`.as("one") }).from(table).where(where).limit(COUNT_CAP + 1).as("c"));
  return r.n;
}
