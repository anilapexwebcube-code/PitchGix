// Numbers for the dashboard and campaign pages. "Opens" and "clicks" count messages with at least one
// event that was not flagged as a bot / pre-load; the raw totals are kept as well.
// A member's numbers cover only their own campaigns and mailboxes; an admin's cover everyone's.
// Without a viewer, the signed-in user is used (and nothing is counted when nobody is signed in).
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { REVIEW_REQUEST_STEP } from "@/db/schema";
import { getCurrentUser } from "./auth";
import { getSettings } from "./settings";
import { isAdmin, type Viewer } from "./scope";

export type Totals = {
  sent: number; opened: number; openedAny: number; clicked: number; clickedAny: number;
  replied: number; bounced: number; unsubscribed: number;
};
const ZERO: Totals = { sent: 0, opened: 0, openedAny: 0, clicked: 0, clickedAny: 0, replied: 0, bounced: 0, unsubscribed: 0 };

const viewerOr = async (v?: Viewer): Promise<Viewer | null> => v ?? (await getCurrentUser());

/** `AND ...` keeping rows of `alias` (messages or events) that belong to the viewer's campaigns or mailboxes. */
function mine(v: Viewer, alias: "m" | "e"): SQL {
  if (isAdmin(v)) return sql``;
  const a = sql.raw(alias);
  return sql`AND (${a}.mailbox_id IN (SELECT id FROM mailboxes WHERE owner_id = ${v.id})
    OR ${a}.campaign_id IN (SELECT id FROM campaigns WHERE owner_id = ${v.id}))`;
}

const NOT_REVIEW = sql.raw(`coalesce(m.step_position, 0) <> ${REVIEW_REQUEST_STEP}`);

function where(v: Viewer, campaignId?: string, since?: Date) {
  // review requests (step -1) go to a client's customers: they are not outreach
  const parts = [sql`m.status <> 'failed'`, NOT_REVIEW];
  if (campaignId) parts.push(sql`m.campaign_id = ${campaignId}`);
  if (since) parts.push(sql`m.sent_at >= ${since}`);
  return sql`${sql.join(parts, sql` AND `)} ${mine(v, "m")}`;
}

export async function totals(opts: { campaignId?: string; since?: Date; viewer?: Viewer } = {}): Promise<Totals> {
  const v = await viewerOr(opts.viewer);
  if (!v) return { ...ZERO };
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
    FROM messages m WHERE ${where(v, opts.campaignId, opts.since)}`);
  return r.rows[0];
}

/** Per-day counts, with days cut in the workspace timezone (not the database server's). */
export async function dailySeries(days: number, campaignId?: string, viewer?: Viewer) {
  const v = await viewerOr(viewer);
  const tz = (await getSettings()).timezone || "UTC";
  // signed out: every day counts zero
  const none = v ? sql`` : sql`AND false`;
  const cm = sql`${campaignId ? sql`AND m.campaign_id = ${campaignId}` : sql``} ${v ? mine(v, "m") : none}`;
  const ce = sql`${campaignId ? sql`AND e.campaign_id = ${campaignId}` : sql``} ${v ? mine(v, "e") : none}`;
  const r = await db.execute<{ day: string; sent: number; replied: number; opened: number }>(sql`
    WITH d AS (
      SELECT generate_series((now() AT TIME ZONE ${tz})::date - ${days - 1}::int, (now() AT TIME ZONE ${tz})::date, interval '1 day')::date AS day
    )
    SELECT to_char(d.day, 'DD Mon') AS day,
      (SELECT count(*) FROM messages m WHERE (m.sent_at AT TIME ZONE ${tz})::date = d.day AND m.status <> 'failed' AND ${NOT_REVIEW} ${cm})::int AS sent,
      (SELECT count(*) FROM events e WHERE (e.created_at AT TIME ZONE ${tz})::date = d.day AND e.type = 'reply' ${ce})::int AS replied,
      (SELECT count(DISTINCT e.message_id) FROM events e WHERE (e.created_at AT TIME ZONE ${tz})::date = d.day AND e.type = 'open' AND NOT e.is_bot ${ce})::int AS opened
    FROM d ORDER BY d.day`);
  return r.rows;
}

type CampaignRow = {
  id: string; name: string; status: string; owner_id: string | null; owner_name: string | null; enrolled: number; active: number; sent: number; opened: number; clicked: number; replied: number; bounced: number;
};

/** The viewer's campaigns with their numbers (an admin: every campaign). */
export async function campaignTable(viewer?: Viewer): Promise<CampaignRow[]> {
  const v = await viewerOr(viewer);
  if (!v) return [];
  const r = await db.execute<CampaignRow>(sql`
    SELECT c.id, c.name, c.status, c.owner_id, u.name AS owner_name,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id)::int AS enrolled,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id AND e.status = 'active')::int AS active,
      (SELECT count(*) FROM messages m WHERE m.campaign_id = c.id AND m.status <> 'failed')::int AS sent,
      (SELECT count(DISTINCT ev.message_id) FROM events ev WHERE ev.campaign_id = c.id AND ev.type = 'open' AND NOT ev.is_bot)::int AS opened,
      (SELECT count(DISTINCT ev.message_id) FROM events ev WHERE ev.campaign_id = c.id AND ev.type = 'click' AND NOT ev.is_bot)::int AS clicked,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id AND e.replied_at IS NOT NULL)::int AS replied,
      (SELECT count(*) FROM messages m WHERE m.campaign_id = c.id AND m.status = 'bounced')::int AS bounced
    FROM campaigns c LEFT JOIN users u ON u.id = c.owner_id ${isAdmin(v) ? sql`` : sql`WHERE c.owner_id = ${v.id}`} ORDER BY c.created_at DESC`);
  return r.rows;
}

export async function recentActivity(limit = 15, campaignId?: string, viewer?: Viewer) {
  const v = await viewerOr(viewer);
  if (!v) return [];
  const r = await db.execute<{
    id: number; type: string; created_at: Date; is_bot: boolean; bot_reason: string | null; detail: string | null; url: string | null;
    email: string | null; contact_id: string | null; campaign: string | null; campaign_id: string | null;
  }>(sql`
    SELECT e.id, e.type, e.created_at, e.is_bot, e.bot_reason, e.detail, e.url, ct.email, ct.id AS contact_id, c.name AS campaign, c.id AS campaign_id
    FROM events e
    LEFT JOIN contacts ct ON ct.id = e.contact_id
    LEFT JOIN campaigns c ON c.id = e.campaign_id
    WHERE e.type <> 'sent' ${campaignId ? sql`AND e.campaign_id = ${campaignId}` : sql``} ${mine(v, "e")}
    ORDER BY e.created_at DESC LIMIT ${limit}`);
  return r.rows;
}
