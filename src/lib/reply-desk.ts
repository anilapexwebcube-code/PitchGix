import "server-only";
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, t } from "@/db";
import { canSeeContact, isAdmin, isUuid, owned, type Viewer } from "./scope";

/**
 * Saved replies this user may use (reply box, Ask box, AI suggestions): every team reply plus their
 * own personal ones. A teammate's personal reply is never shown or used, not even for an admin's picker.
 */
export const visibleTo = (userId: string) =>
  or(eq(t.savedReplies.visibility, "team"), eq(t.savedReplies.createdBy, userId))!;

/** Saved replies listed in the Reply Desk: what the user may use; an admin sees everyone's. */
export const listedFor = (v: Viewer): SQL | undefined => (isAdmin(v) ? undefined : visibleTo(v.id));

/** A saved reply may be changed or deleted only by its creator or an admin (team replies too). */
export const canEditReply = (v: Viewer, reply: { createdBy: string | null }) => isAdmin(v) || reply.createdBy === v.id;

/** Filter for saved replies the user may change or delete. */
export const editableBy = (v: Viewer): SQL | undefined => owned(v, t.savedReplies.createdBy);

/** The user as a Viewer: callers that only have a user id get the role from the database. */
export async function viewerOf(v: Viewer | string): Promise<Viewer> {
  if (typeof v !== "string") return { id: v.id, role: v.role };
  const u = await db.query.users.findFirst({ where: eq(t.users.id, v), columns: { id: true, role: true } });
  if (!u) throw new Error("Not signed in.");
  return u;
}

/** Counts the saved replies that went out in an inbox reply (or were copied in the Ask box: no contact). Unknown or hidden ids are ignored. */
export async function recordReplyUses(user: Viewer | string, contactId: string | null, raw: string) {
  const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter(isUuid))].slice(0, 20);
  if (!ids.length) return;
  const v = await viewerOf(user);
  const rows = await db.select({ id: t.savedReplies.id }).from(t.savedReplies)
    .where(and(inArray(t.savedReplies.id, ids), visibleTo(v.id)));
  if (!rows.length) return;
  // the contact is recorded only when it is the user's own (it feeds the reply results)
  const contact = contactId && (await canSeeContact(v, contactId)) ? contactId : null;
  const found = rows.map((r) => r.id);
  await db.update(t.savedReplies).set({ useCount: sql`${t.savedReplies.useCount} + 1`, lastUsedAt: new Date() })
    .where(inArray(t.savedReplies.id, found));
  await db.insert(t.savedReplyUses).values(found.map((replyId) => ({ replyId, contactId: contact, userId: v.id })));
}

/**
 * What happened after a saved reply was used in an inbox reply: did the contact answer within 14 days,
 * and did their deal reach Agreed / Published / Paid afterwards. Uses from the Ask box have no contact and are not counted.
 * With `onlyUserId`, only that user's own uses count, so nobody learns about a teammate's contacts
 * (pass `usesOf(viewer)`: a member's own uses, everyone's for an admin).
 */
export type Outcome = { tracked: number; replied: number; won: number };
export async function replyOutcomes(ids?: string[], onlyUserId?: string): Promise<Map<string, Outcome>> {
  if (ids && !ids.length) return new Map();
  const only = ids ? sql`AND u.reply_id IN (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``;
  const mine = onlyUserId ? sql`AND u.user_id = ${onlyUserId}::uuid` : sql``;
  const r = await db.execute<{ reply_id: string; tracked: number; replied: number; won: number }>(sql`
    SELECT u.reply_id, count(*)::int AS tracked,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM inbound_messages im WHERE im.contact_id = u.contact_id AND im.kind = 'reply'
          AND im.received_at > u.used_at AND im.received_at < u.used_at + interval '14 days'))::int AS replied,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM deals d WHERE d.contact_id = u.contact_id AND d.stage IN ('agreed', 'published', 'paid')
          AND d.stage_changed_at >= u.used_at))::int AS won
    FROM saved_reply_uses u WHERE u.contact_id IS NOT NULL ${only} ${mine}
    GROUP BY u.reply_id`);
  return new Map(r.rows.map((x) => [x.reply_id, { tracked: x.tracked, replied: x.replied, won: x.won }]));
}

/** Whose saved-reply uses a viewer's results are built from: their own; everyone's for an admin. */
export const usesOf = (v: Viewer): string | undefined => (isAdmin(v) ? undefined : v.id);

/** Enough uses to say something about a reply's results. */
export const RATED_AFTER = 3;
