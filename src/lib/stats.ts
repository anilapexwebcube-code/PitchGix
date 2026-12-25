// Numbers for the dashboard and campaign pages. "Opens" and "clicks" count messages with at least one
// event that was not flagged as a bot / pre-load; the raw totals are kept as well.
// A member's numbers cover only their own campaigns and mailboxes; an admin's cover everyone's.
// Without a viewer, the signed-in user is used (and nothing is counted when nobody is signed in).
import { startOfLocalDay } from "@/lib/schedule";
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
  // arrays, so the database looks each mailbox and campaign up in its index instead of reading everyone's emails
  return sql`AND (${a}.mailbox_id = ANY(ARRAY(SELECT id FROM mailboxes WHERE owner_id = ${v.id}))
    OR ${a}.campaign_id = ANY(ARRAY(SELECT id FROM campaigns WHERE owner_id = ${v.id})))`;
}

const NOT_REVIEW = sql.raw(`coalesce(m.step_position, 0) <> ${REVIEW_REQUEST_STEP}`);

function where(v: Viewer, campaignId?: string, since?: Date) {
  // review requests (step -1) go to a client's customers: they are not outreach
  const parts = [sql`m.status <> 'failed'`, NOT_REVIEW];
  if (campaignId) parts.push(sql`m.campaign_id = ${campaignId}`);
  if (since) parts.push(sql`m.sent_at >= ${since}`);
  return sql`${sql.join(parts, sql` AND `)} ${mine(v, "m")}`;
}

/** One look per email at its events; everyone's emails read the events once, together. */
function eventsOf(v: Viewer, since?: Date): SQL {
  const flags = sql`bool_or(type = 'open' AND NOT is_bot) AS opened, bool_or(type = 'open') AS opened_any,
      bool_or(type = 'click' AND NOT is_bot) AS clicked, bool_or(type = 'click') AS clicked_any, bool_or(type = 'unsubscribe') AS unsubscribed
      FROM events WHERE type IN ('open', 'click', 'unsubscribe')`;
  // an email's events come after it was sent
  return isAdmin(v) && since
    ? sql`LEFT JOIN (SELECT message_id, ${flags} AND created_at >= ${since} GROUP BY message_id) e ON e.message_id = m.id`
    : sql`LEFT JOIN LATERAL (SELECT ${flags} AND message_id = m.id) e ON true`;
}

const TOTALS: Record<keyof Totals, SQL> = {
  sent: sql`true`, opened: sql`e.opened`, openedAny: sql`e.opened_any`, clicked: sql`e.clicked`, clickedAny: sql`e.clicked_any`,
  replied: sql`m.replied_at IS NOT NULL`, bounced: sql`m.status = 'bounced'`, unsubscribed: sql`e.unsubscribed`,
};
const count = (and: SQL, end: string) => sql.join(Object.entries(TOTALS).map(([k, x]) => sql`count(*) FILTER (WHERE ${x} ${and})::int AS ${sql.identifier(k + end)}`), sql`, `);

export async function totals(opts: { campaignId?: string; since?: Date; viewer?: Viewer } = {}): Promise<Totals> {
  const v = await viewerOr(opts.viewer);
  if (!v) return { ...ZERO };
  const r = await db.execute<Totals>(sql`SELECT ${count(sql``, "")} FROM messages m ${eventsOf(v, opts.since)} WHERE ${where(v, opts.campaignId, opts.since)}`);
  return r.rows[0];
}

/** The numbers since a day, and since an earlier day (which include them), read together. */
export async function totalsSince(viewer: Viewer, since: Date, earlier: Date): Promise<[Totals, Totals]> {
  const r = await db.execute<Record<string, number>>(sql`SELECT ${count(sql`AND m.sent_at >= ${since}`, "")}, ${count(sql``, "_all")}
    FROM messages m ${eventsOf(viewer, earlier)} WHERE ${where(viewer, undefined, earlier)}`);
  const pick = (end: string) => Object.fromEntries(Object.keys(TOTALS).map((k) => [k, r.rows[0][k + end]])) as Totals;
  return [pick(""), pick("_all")];
}

/** Per-day counts, with days cut in the workspace timezone (not the database server's). */
export async function dailySeries(days: number, campaignId?: string, viewer?: Viewer) {
  const v = await viewerOr(viewer);
  const tz = (await getSettings()).timezone || "UTC";
  // signed out: every day counts zero
  const none = v ? sql`` : sql`AND false`;
  const cm = sql`${campaignId ? sql`AND m.campaign_id = ${campaignId}` : sql``} ${v ? mine(v, "m") : none}`;
  const ce = sql`${campaignId ? sql`AND e.campaign_id = ${campaignId}` : sql``} ${v ? mine(v, "e") : none}`;
  const from = sql`(((now() AT TIME ZONE ${tz})::date - ${days - 1}::int)::timestamp AT TIME ZONE ${tz})`;
  const r = await db.execute<{ day: string; sent: number; replied: number; opened: number }>(sql`
    WITH d AS (
      SELECT generate_series((now() AT TIME ZONE ${tz})::date - ${days - 1}::int, (now() AT TIME ZONE ${tz})::date, interval '1 day')::date AS day
    ), m AS (
      SELECT (m.sent_at AT TIME ZONE ${tz})::date AS day, count(*)::int AS sent FROM messages m
      WHERE m.sent_at >= ${from} AND m.status <> 'failed' AND ${NOT_REVIEW} ${cm} GROUP BY 1
    ), e AS (
      SELECT (e.created_at AT TIME ZONE ${tz})::date AS day, count(*) FILTER (WHERE e.type = 'reply')::int AS replied,
        count(DISTINCT e.message_id) FILTER (WHERE e.type = 'open' AND NOT e.is_bot)::int AS opened FROM events e
      WHERE e.created_at >= ${from} AND e.type IN ('reply', 'open') ${ce} GROUP BY 1
    )
    SELECT to_char(d.day, 'DD Mon') AS day, coalesce(m.sent, 0) AS sent, coalesce(e.replied, 0) AS replied, coalesce(e.opened, 0) AS opened
    FROM d LEFT JOIN m ON m.day = d.day LEFT JOIN e ON e.day = d.day ORDER BY d.day`);
  return r.rows;
}

type CampaignRow = {
  id: string; name: string; status: string; owner_id: string | null; kind: string | null; enrolled: number; active: number; sent: number; opened: number; clicked: number; replied: number; bounced: number;
};

/** The viewer's newest campaigns with their numbers (an admin: every user's), all of them or those with `q` in the name. */
export async function campaignTable(viewer: Viewer | undefined, o: { q?: string; limit: number }): Promise<CampaignRow[]> {
  const v = await viewerOr(viewer);
  if (!v) return [];
  const r = await db.execute<CampaignRow>(sql`
    SELECT c.id, c.name, c.status, c.owner_id, c.settings->>'kind' AS kind,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id)::int AS enrolled,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id AND e.status = 'active')::int AS active,
      (SELECT count(*) FROM messages m WHERE m.campaign_id = c.id AND m.status <> 'failed')::int AS sent,
      (SELECT count(DISTINCT ev.message_id) FROM events ev WHERE ev.campaign_id = c.id AND ev.type = 'open' AND NOT ev.is_bot)::int AS opened,
      (SELECT count(DISTINCT ev.message_id) FROM events ev WHERE ev.campaign_id = c.id AND ev.type = 'click' AND NOT ev.is_bot)::int AS clicked,
      (SELECT count(*) FROM enrollments e WHERE e.campaign_id = c.id AND e.replied_at IS NOT NULL)::int AS replied,
      (SELECT count(*) FROM messages m WHERE m.campaign_id = c.id AND m.status = 'bounced')::int AS bounced
    FROM (SELECT * FROM campaigns WHERE ${isAdmin(v) ? sql`true` : sql`owner_id = ${v.id}`}
      ${o.q ? sql`AND name ILIKE ${`%${o.q.replace(/[\\%_]/g, "\\$&")}%`}` : sql``} ORDER BY created_at DESC LIMIT ${o.limit}) c
    ORDER BY c.created_at DESC`);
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

/** Emails sent today by each of the given mailboxes, in one query: each day starts in the mailbox's own time zone. */
export async function sentTodayBy(mailboxes: { id: string; timezone: string }[]): Promise<Map<string, number>> {
  if (!mailboxes.length) return new Map();
  const r = await db.execute<{ id: string; n: number }>(sql`
    SELECT mailbox_id AS id, count(*)::int AS n FROM messages
    WHERE mailbox_id IN (${sql.join(mailboxes.map((m) => sql`${m.id}::uuid`), sql`, `)}) AND status = 'sent' AND sent_at >= now() - interval '2 days'
      AND sent_at >= CASE mailbox_id ${sql.join(mailboxes.map((m) => sql`WHEN ${m.id}::uuid THEN ${startOfLocalDay(m.timezone)}::timestamptz`), sql` `)} END
    GROUP BY mailbox_id`);
  return new Map(r.rows.map((x) => [x.id, x.n]));
}
