import "server-only";
// The open inbox asks for new mail itself, so it does not wait for the engine's next round.
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { syncMailbox } from "../engine/sync";
import { parallel } from "../parallel";
import { readFeed } from "./box";
import { mailReady } from "./ready";

/** Looks into the user's mailboxes that were not looked at in the last 45 seconds, and reads older mail for a few seconds. */
export async function checkMail(userId: string): Promise<{ found: number; more: boolean }> {
  const old = sql`now() - interval '45 seconds'`, ready = await mailReady(), deadline = Date.now() + 8000;
  const mine = and(eq(t.mailboxes.ownerId, userId), eq(t.mailboxes.status, "active"));
  let found = 0, more = false;
  // claimed before reading: two open tabs, or the engine, do not read the same mailbox twice
  const due = await db.update(t.mailboxes).set({ lastSyncAt: sql`now()` }).where(and(mine, or(isNull(t.mailboxes.lastSyncAt), lt(t.mailboxes.lastSyncAt, old)))).returning();
  await parallel(due, 4, (mb) => syncMailbox(mb, deadline).then((n) => { found += n; }).catch((e) => console.error(`[check mail] ${mb.email}:`, e)));
  if (!ready) return { found, more };
  const feeds = await db.select({ mb: t.mailboxes }).from(t.mailFeeds).innerJoin(t.mailboxes, eq(t.mailboxes.id, t.mailFeeds.mailboxId))
    .where(and(mine, or(eq(t.mailFeeds.complete, false), isNull(t.mailFeeds.checkedAt), lt(t.mailFeeds.checkedAt, old))));
  await parallel(feeds, 4, ({ mb }) => readFeed(mb, deadline).then((r) => { found += r?.fresh ?? 0; more ||= !!r && !r.complete; }).catch((e) => console.error(`[check mail] ${mb.email}:`, e)));
  return { found, more };
}
