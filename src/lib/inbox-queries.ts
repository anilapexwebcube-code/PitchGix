// Conversations with replies, shared by the Inbox page, the dashboard and the menu badge.
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** One row per contact who replied: i = their replies, o = our last sent email, c = the contact. */
export const INBOX_BASE = sql`
    FROM (SELECT contact_id, max(received_at) AS last_in, count(*) FILTER (WHERE read_at IS NULL)::int AS unread, count(*)::int AS n
          FROM inbound_messages WHERE kind = 'reply' AND contact_id IS NOT NULL GROUP BY contact_id) i
    JOIN contacts c ON c.id = i.contact_id
    LEFT JOIN LATERAL (SELECT max(sent_at) AS last_out FROM messages WHERE contact_id = c.id AND status = 'sent') o ON true`;

/** Their latest reply is newer than our latest email and than "mark done". */
export const NEEDS_REPLY = sql`(o.last_out IS NULL OR o.last_out < i.last_in) AND (c.inbox_done_at IS NULL OR c.inbox_done_at < i.last_in)`;

export async function needsReplyCount(): Promise<number> {
  const r = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n ${INBOX_BASE} WHERE ${NEEDS_REPLY}`);
  return r.rows[0]?.n ?? 0;
}

export type WaitingRow = {
  contact_id: string; email: string; first_name: string; last_name: string; domain: string;
  last_in: Date; unread: number; snippet: string; price: string | null; stage: string | null;
};

/** The newest conversations that need a reply, for the dashboard. */
export async function waitingReplies(limit: number): Promise<WaitingRow[]> {
  const r = await db.execute<WaitingRow>(sql`
    SELECT c.id AS contact_id, c.email, c.first_name, c.last_name, c.domain, i.last_in, i.unread,
           li.snippet, li.price_mentioned AS price, d.stage
    ${INBOX_BASE}
    JOIN LATERAL (SELECT snippet, price_mentioned FROM inbound_messages
                  WHERE contact_id = c.id AND kind = 'reply' ORDER BY received_at DESC LIMIT 1) li ON true
    LEFT JOIN LATERAL (SELECT stage FROM deals WHERE contact_id = c.id ORDER BY created_at DESC LIMIT 1) d ON true
    WHERE ${NEEDS_REPLY}
    ORDER BY i.last_in DESC LIMIT ${limit}`);
  return r.rows;
}
