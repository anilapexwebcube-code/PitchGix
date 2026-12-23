// Conversations with replies, shared by the Inbox page, the dashboard and the menu badge.
// A member sees only conversations with their own contacts, in their own mailboxes; an admin sees all.
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "./auth";
import { isAdmin, type Viewer } from "./scope";

/**
 * Filters for the viewer's part of the inbox (empty for an admin). Each is an `AND ...` for a
 * sub-query on one table: `inbound` / `sent` for inbound_messages / messages (by mailbox), `deal` for deals.
 */
export function inboxScope(v: Viewer): { inbound: SQL; sent: SQL; contact: SQL; deal: SQL } {
  if (isAdmin(v)) return { inbound: sql``, sent: sql``, contact: sql``, deal: sql`` };
  const mailboxes = sql`(SELECT id FROM mailboxes WHERE owner_id = ${v.id})`;
  return {
    inbound: sql`AND mailbox_id IN ${mailboxes}`,
    sent: sql`AND mailbox_id IN ${mailboxes}`,
    contact: sql`AND c.created_by = ${v.id}`,
    deal: sql`AND owner_id = ${v.id}`,
  };
}

/** One row per contact who replied: i = their replies, o = our last sent email, c = the contact. `only` narrows an admin's view (`AND c...`). */
export function inboxBase(v: Viewer, only: SQL = sql``): SQL {
  const s = inboxScope(v);
  return sql`
    FROM (SELECT contact_id, max(received_at) AS last_in, count(*) FILTER (WHERE read_at IS NULL)::int AS unread, count(*)::int AS n
          FROM inbound_messages WHERE kind = 'reply' AND contact_id IS NOT NULL ${s.inbound} GROUP BY contact_id) i
    JOIN contacts c ON c.id = i.contact_id ${s.contact} ${only}
    LEFT JOIN LATERAL (SELECT max(sent_at) AS last_out FROM messages WHERE contact_id = c.id AND status = 'sent' ${s.sent}) o ON true`;
}

/** Their latest reply is newer than our latest email and than "mark done". */
export const NEEDS_REPLY = sql`(o.last_out IS NULL OR o.last_out < i.last_in) AND (c.inbox_done_at IS NULL OR c.inbox_done_at < i.last_in)`;

/** Conversations waiting for the viewer (the signed-in user when none is given; 0 when signed out). */
export async function needsReplyCount(viewer?: Viewer): Promise<number> {
  const v = viewer ?? (await getCurrentUser());
  if (!v) return 0;
  const r = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n ${inboxBase(v)} WHERE ${NEEDS_REPLY}`);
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
