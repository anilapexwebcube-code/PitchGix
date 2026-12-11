// Numbers for the dashboard and campaign pages. "Opens" and "clicks" count messages with at least one
// event that was not flagged as a bot / pre-load; the raw totals are kept as well.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getSettings } from "./settings";

export type Totals = {
  sent: number; opened: number; openedAny: number; clicked: number; clickedAny: number;
  replied: number; bounced: number; unsubscribed: number;
};

function where(campaignId?: string, since?: Date) {
  const parts = [sql`m.status <> 'failed'`];
  if (campaignId) parts.push(sql`m.campaign_id = ${campaignId}`);
  if (since) parts.push(sql`m.sent_at >= ${since}`);
  return sql.join(parts, sql` AND `);
}

export async function totals(opts: { campaignId?: string; since?: Date } = {}): Promise<Totals> {
  const r = await db.execute<Totals>(sql`
    SELECT
      count(*)::int AS sent,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.message_id = m.id AND e.type = 'open' AND NOT e.is_bot))::int AS opened,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.message_id = m.id AND e.type = 'open'))::int AS "openedAny",
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.message_id = m.id AND e.type = 'click' AND NOT e.is_bot))::int AS clicked,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.message_id = m.id AND e.type = 'click'))::int AS "clickedAny",
      count(*) FILTER (WHERE m.replied_at IS NOT NULL)::int AS replied,
      count(*) FILTER (WHERE m.status = 'bounced')::int AS bounced,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.message_id = m.id AND e.type = 'unsubscribe'))::int AS unsubscribed
    FROM messages m WHERE ${where(opts.campaignId, opts.since)}`);
  return r.rows[0];
}

/** Per-day counts, with days cut in the workspace timezone (not the database server's). */
export async function dailySeries(days: number, campaignId?: string) {
  const tz = (await getSettings()).timezone || "UTC";
  const cm = campaignId ? sql`AND m.campaign_id = ${campaignId}` : sql``;
  const ce = campaignId ? sql`AND e.campaign_id = ${campaignId}` : sql``;
  const r = await db.execute<{ day: string; sent: number; replied: number; opened: number }>(sql`
    WITH d AS (
      SELECT generate_series((now() AT TIME ZONE ${tz})::date - ${days - 1}::int, (now() AT TIME ZONE ${tz})::date, interval '1 day')::date AS day
    )
    SELECT to_char(d.day, 'DD Mon') AS day,
      (SELECT count(*) FROM messages m WHERE (m.sent_at AT TIME ZONE ${tz})::date = d.day AND m.status <> 'failed' ${cm})::int AS sent,
      (SELECT count(*) FROM events e WHERE (e.created_at AT TIME ZONE ${tz})::date = d.day AND e.type = 'reply' ${ce})::int AS replied,
      (SELECT count(DISTINCT e.message_id) FROM events e WHERE (e.created_at AT TIME ZONE ${tz})::date = d.day AND e.type = 'open' AND NOT e.is_bot ${ce})::int AS opened
    FROM d ORDER BY d.day`);
  return r.rows;
}

export async function campaignTable() {
  const r = await db.execute<{
    id: string; name: string; status: string; enrolled: number; active: number; sent: number; opened: number; clicked: number; replied: number; bounced: number;
  }>(sql`
    SELECT c.id, c.name, c.status,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id)::int AS enrolled,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id AND e.status = 'active')::int AS active,
      (SELECT count(*) FROM messages m WHERE m.campaign_id = c.id AND m.status <> 'failed')::int AS sent,
      (SELECT count(DISTINCT ev.message_id) FROM events ev WHERE ev.campaign_id = c.id AND ev.type = 'open' AND NOT ev.is_bot)::int AS opened,
      (SELECT count(DISTINCT ev.message_id) FROM events ev WHERE ev.campaign_id = c.id AND ev.type = 'click' AND NOT ev.is_bot)::int AS clicked,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id AND e.replied_at IS NOT NULL)::int AS replied,
      (SELECT count(*) FROM messages m WHERE m.campaign_id = c.id AND m.status = 'bounced')::int AS bounced
    FROM campaigns c ORDER BY c.created_at DESC`);
  return r.rows;
}

export async function recentActivity(limit = 15, campaignId?: string) {
  const r = await db.execute<{
    id: number; type: string; created_at: Date; is_bot: boolean; bot_reason: string | null; detail: string | null; url: string | null;
    email: string | null; contact_id: string | null; campaign: string | null; campaign_id: string | null;
  }>(sql`
    SELECT e.id, e.type, e.created_at, e.is_bot, e.bot_reason, e.detail, e.url, ct.email, ct.id AS contact_id, c.name AS campaign, c.id AS campaign_id
    FROM events e
    LEFT JOIN contacts ct ON ct.id = e.contact_id
    LEFT JOIN campaigns c ON c.id = e.campaign_id
    WHERE e.type <> 'sent' ${campaignId ? sql`AND e.campaign_id = ${campaignId}` : sql``}
    ORDER BY e.created_at DESC LIMIT ${limit}`);
  return r.rows;
}
