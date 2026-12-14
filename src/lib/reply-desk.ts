import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db, t } from "@/db";

/** Saved replies this user may see: every team reply plus their own personal ones. */
export const visibleTo = (userId: string) =>
  or(eq(t.savedReplies.visibility, "team"), eq(t.savedReplies.createdBy, userId))!;

/** Counts the saved replies that went out in an inbox reply. Unknown or hidden ids are ignored. */
export async function recordReplyUses(userId: string, contactId: string, raw: string) {
  const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)))].slice(0, 20);
  if (!ids.length) return;
  const rows = await db.select({ id: t.savedReplies.id }).from(t.savedReplies)
    .where(and(inArray(t.savedReplies.id, ids), visibleTo(userId)));
  if (!rows.length) return;
  const found = rows.map((r) => r.id);
  await db.update(t.savedReplies).set({ useCount: sql`${t.savedReplies.useCount} + 1`, lastUsedAt: new Date() })
    .where(inArray(t.savedReplies.id, found));
  await db.insert(t.savedReplyUses).values(found.map((replyId) => ({ replyId, contactId, userId })));
}
