// Conversations with replies, shared by the Inbox page, the dashboard and the menu badge.
// A member sees only conversations with their own contacts, in their own mailboxes; an admin sees all.
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { Viewer } from "./scope";

/** A viewer, or many at once: `id` may be a column of an outer query. */
type Who = { id: string | SQL; role: Viewer["role"] };

/**
 * Filters for the viewer's part of the inbox (empty for an admin). Each is an `AND ...` for a
 * sub-query on one table: `inbound` / `sent` for inbound_messages / messages (by mailbox), `deal` for deals.
 */
export function inboxScope(v: Who): { inbound: SQL; sent: SQL; contact: SQL; deal: SQL } {
  if (v.role === "admin") return { inbound: sql``, sent: sql``, contact: sql``, deal: sql`` };
  // an array, so each mailbox is looked up in the indexes by mailbox
  const mailboxes = sql`(ARRAY(SELECT id FROM mailboxes WHERE owner_id = ${v.id}))`;
  return {
    inbound: sql`AND mailbox_id = ANY ${mailboxes}`,
    sent: sql`AND mailbox_id = ANY ${mailboxes}`,
    contact: sql`AND c.created_by = ${v.id}`,
    deal: sql`AND owner_id = ${v.id}`,
  };
}

/**
 * One row per contact who replied: i = their replies, o = our last sent email, c = the contact. `only` narrows an admin's view (`AND c...`).
 * `withSent` adds the people the viewer wrote to by hand who have not answered: `last_in` is empty for them. `last_at` is there for everyone.
 */
export function inboxBase(v: Who, only: SQL = sql``, withSent = false): SQL {
  const s = inboxScope(v);
  // coalesce: the emails are found by contact; without it the database also reads every email of a busy mailbox, per contact
  const sent = v.role === "admin" ? sql`` : sql`AND coalesce(mailbox_id = ANY(ARRAY(SELECT id FROM mailboxes WHERE owner_id = ${v.id})), false)`;
  const written = withSent ? sql`
          UNION ALL
          SELECT contact_id, NULL, max(sent_at), 0, 0 FROM messages m
          WHERE sent_by_user_id IS NOT NULL AND contact_id IS NOT NULL AND status IN ('sent', 'bounced') ${s.sent}
            AND NOT EXISTS (SELECT 1 FROM inbound_messages WHERE contact_id = m.contact_id AND kind = 'reply' ${s.inbound})
          GROUP BY contact_id` : sql``;
  return sql`
    FROM (SELECT contact_id, max(received_at) AS last_in, max(received_at) AS last_at, count(*) FILTER (WHERE read_at IS NULL)::int AS unread, count(*)::int AS n
          FROM inbound_messages WHERE kind = 'reply' AND contact_id IS NOT NULL ${s.inbound} GROUP BY contact_id${written}) i
    JOIN contacts c ON c.id = i.contact_id ${s.contact} ${only}
    LEFT JOIN LATERAL (SELECT sent_at AS last_out FROM messages WHERE contact_id = c.id AND status = 'sent' AND sent_at IS NOT NULL ${sent} ORDER BY sent_at DESC LIMIT 1) o ON true`;
}

/** Their latest reply is newer than our latest email and than "mark done". */
export const NEEDS_REPLY = sql`(o.last_out IS NULL OR o.last_out < i.last_in) AND (c.inbox_done_at IS NULL OR c.inbox_done_at < i.last_in)`;

/** How many conversations wait, as a query. */
export const needsReplySql = (v: Who): SQL => sql`SELECT count(*)::int AS n ${inboxBase(v)} WHERE ${NEEDS_REPLY}`;

/** Conversations waiting for the viewer. */
export async function needsReplyCount(viewer: Viewer): Promise<number> {
  const r = await db.execute<{ n: number }>(needsReplySql(viewer));
  return r.rows[0]?.n ?? 0;
}

export type WaitingRow = {
  contact_id: string; email: string; first_name: string; last_name: string; domain: string;
  last_in: Date; unread: number; snippet: string; price: string | null; stage: string | null;
};

/** The newest conversations that need a reply, for the dashboard. */
export async function waitingReplies(v: Viewer, limit: number): Promise<WaitingRow[]> {
  const s = inboxScope(v);
  const r = await db.execute<WaitingRow>(sql`
    SELECT c.id AS contact_id, c.email, c.first_name, c.last_name, c.domain, i.last_in, i.unread,
           li.snippet, li.price_mentioned AS price, d.stage
    ${inboxBase(v)}
    JOIN LATERAL (SELECT snippet, price_mentioned FROM inbound_messages
                  WHERE contact_id = c.id AND kind = 'reply' ${s.inbound} ORDER BY received_at DESC LIMIT 1) li ON true
    LEFT JOIN LATERAL (SELECT stage FROM deals WHERE contact_id = c.id ${s.deal} ORDER BY created_at DESC LIMIT 1) d ON true
    WHERE ${NEEDS_REPLY}
    ORDER BY i.last_in DESC LIMIT ${limit}`);
  return r.rows;
}
