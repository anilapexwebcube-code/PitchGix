import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db, t } from "@/db";

/** Saved replies this user may see: every team reply plus their own personal ones. */
export const visibleTo = (userId: string) =>
  or(eq(t.savedReplies.visibility, "team"), eq(t.savedReplies.createdBy, userId))!;

/** Counts the saved replies that went out in an inbox reply (or were copied in the Ask box: no contact). Unknown or hidden ids are ignored. */
export async function recordReplyUses(userId: string, contactId: string | null, raw: string) {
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

/**
 * What happened after a saved reply was used in an inbox reply: did the contact answer within 14 days,
 * and did their deal reach Agreed / Published / Paid afterwards. Uses from the Ask box have no contact and are not counted.
 */
export type Outcome = { tracked: number; replied: number; won: number };
export async function replyOutcomes(ids?: string[]): Promise<Map<string, Outcome>> {
  if (ids && !ids.length) return new Map();
  const only = ids ? sql`AND u.reply_id IN (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``;
  const r = await db.execute<{ reply_id: string; tracked: number; replied: number; won: number }>(sql`
    SELECT u.reply_id, count(*)::int AS tracked,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM inbound_messages im WHERE im.contact_id = u.contact_id AND im.kind = 'reply'
          AND im.received_at > u.used_at AND im.received_at < u.used_at + interval '14 days'))::int AS replied,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM deals d WHERE d.contact_id = u.contact_id AND d.stage IN ('agreed', 'published', 'paid')
          AND d.stage_changed_at >= u.used_at))::int AS won
    FROM saved_reply_uses u WHERE u.contact_id IS NOT NULL ${only}
    GROUP BY u.reply_id`);
  return new Map(r.rows.map((x) => [x.reply_id, { tracked: x.tracked, replied: x.replied, won: x.won }]));
}

/** Enough uses to say something about a reply's results. */
export const RATED_AFTER = 3;
