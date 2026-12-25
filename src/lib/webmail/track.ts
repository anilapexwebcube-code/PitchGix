import "server-only";
// What happened to the emails that went out, campaigns and hand-written ones together.
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { isAdmin, type Viewer } from "../scope";

export const SHOW = { all: "All", opened: "Opened", unopened: "Not opened", clicked: "Clicked", replied: "Answered", bounced: "Bounced" } as const;
export type Show = keyof typeof SHOW;
export const KIND = { all: "All emails", bulk: "Campaigns and bulk", personal: "Written by hand" } as const;
export type KindOf = keyof typeof KIND;
export type TrackAsk = { days: number; kind: KindOf; show: Show; q: string; page: number; size: number };

export type Totals = { sent: number; tracked: number; opened: number; clicked: number; replied: number; bounced: number };
export type TrackRow = {
  id: string; to: string; subject: string; at: Date; status: string; tracked: boolean; opens: number; clicks: number; replied: boolean; error: string | null;
  contactId: string | null; campaignId: string | null; campaign: string | null; owner_id: string | null; events: { type: "open" | "click"; at: string; url: string | null }[];
};

// a click shows it was read, also when the mail program blocked the picture that counts opens
const OPENED = sql`(m.open_count > 0 OR m.click_count > 0)`;
/** The mail services most people use, by the domain of the address. */
const SERVICE = sql`CASE WHEN d.dom IN ('gmail.com', 'googlemail.com') THEN 'Gmail' WHEN d.dom IN ('outlook.com', 'hotmail.com', 'live.com', 'msn.com') OR d.dom LIKE 'hotmail.%' OR d.dom LIKE 'outlook.%' THEN 'Outlook, Hotmail' WHEN d.dom LIKE 'yahoo.%' OR d.dom IN ('ymail.com', 'rocketmail.com') THEN 'Yahoo' WHEN d.dom IN ('icloud.com', 'me.com', 'mac.com') THEN 'iCloud' ELSE d.dom END`;

function source(v: Viewer, a: Pick<TrackAsk, "days" | "kind">): SQL {
  return sql`
    FROM messages m JOIN mailboxes mb ON mb.id = m.mailbox_id LEFT JOIN campaigns c ON c.id = m.campaign_id
    LEFT JOIN LATERAL (SELECT coalesce((c.settings->>'trackOpens')::boolean, EXISTS (SELECT 1 FROM events s WHERE s.message_id = m.id AND s.type = 'sent' AND s.url = 'tracked')) AS on) tr ON true
    WHERE m.sent_at > now() - make_interval(days => ${a.days}) AND m.status IN ('sent', 'bounced') AND coalesce(m.step_position, 0) >= 0
      ${isAdmin(v) ? sql`` : sql`AND mb.owner_id = ${v.id}`}
      ${a.kind === "bulk" ? sql`AND m.sent_by_user_id IS NULL AND m.campaign_id IS NOT NULL` : a.kind === "personal" ? sql`AND m.sent_by_user_id IS NOT NULL` : sql``}`;
}

export async function trackPage(v: Viewer, a: TrackAsk) {
  const from = source(v, a), like = `%${a.q.replace(/[\\%_]/g, "\\$&")}%`;
  const show = ({ all: sql`true`, opened: OPENED, unopened: sql`(m.status = 'sent' AND tr.on AND NOT ${OPENED})`, clicked: sql`m.click_count > 0`, replied: sql`m.replied_at IS NOT NULL`, bounced: sql`m.status = 'bounced'` } satisfies Record<Show, SQL>)[a.show];
  const where = sql`${from} AND ${show} ${a.q ? sql`AND (m.to_email ILIKE ${like} OR m.subject ILIKE ${like})` : sql``}`;
  const [totals, services, links, rows, count] = await Promise.all([
    db.execute<Totals>(sql`SELECT count(*)::int AS sent, count(*) FILTER (WHERE tr.on)::int AS tracked, count(*) FILTER (WHERE ${OPENED})::int AS opened, count(*) FILTER (WHERE m.click_count > 0)::int AS clicked,
      count(*) FILTER (WHERE m.replied_at IS NOT NULL)::int AS replied, count(*) FILTER (WHERE m.status = 'bounced')::int AS bounced ${from}`),
    db.execute<{ service: string } & Totals>(sql`
      SELECT ${SERVICE} AS service, count(*)::int AS sent, count(*) FILTER (WHERE d.tracked)::int AS tracked, count(*) FILTER (WHERE d.opened)::int AS opened, count(*) FILTER (WHERE d.clicked)::int AS clicked, count(*) FILTER (WHERE d.replied)::int AS replied, count(*) FILTER (WHERE d.bounced)::int AS bounced
      FROM (SELECT lower(split_part(m.to_email, '@', 2)) AS dom, tr.on AS tracked, ${OPENED} AND tr.on AS opened, m.click_count > 0 AS clicked, m.replied_at IS NOT NULL AS replied, m.status = 'bounced' AS bounced ${from}) d
      GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`),
    db.execute<{ url: string; people: number; clicks: number }>(sql`
      SELECT e.url, count(DISTINCT e.message_id)::int AS people, count(*)::int AS clicks FROM events e JOIN mailboxes mb ON mb.id = e.mailbox_id LEFT JOIN messages m ON m.id = e.message_id
      WHERE e.type = 'click' AND NOT e.is_bot AND e.url IS NOT NULL AND e.created_at > now() - make_interval(days => ${a.days}) ${isAdmin(v) ? sql`` : sql`AND mb.owner_id = ${v.id}`}
        ${a.kind === "bulk" ? sql`AND m.sent_by_user_id IS NULL AND m.campaign_id IS NOT NULL` : a.kind === "personal" ? sql`AND m.sent_by_user_id IS NOT NULL` : sql``}
      GROUP BY 1 ORDER BY 2 DESC, 3 DESC LIMIT 8`),
    db.execute<Omit<TrackRow, "events">>(sql`SELECT m.id, m.to_email AS to, m.subject, m.sent_at AS at, m.status, tr.on AS tracked, m.open_count AS opens, m.click_count AS clicks, m.replied_at IS NOT NULL AS replied, m.error,
      m.contact_id AS "contactId", c.id AS "campaignId", c.name AS campaign, mb.owner_id ${where} ORDER BY m.sent_at DESC, m.id LIMIT ${a.size} OFFSET ${(a.page - 1) * a.size}`),
    db.execute<{ n: number }>(sql`SELECT count(*)::int AS n ${where}`),
  ]);
  const ids = rows.rows.filter((r) => r.opens || r.clicks).map((r) => r.id);
  const events = ids.length ? await db.execute<{ id: string; type: "open" | "click"; at: Date; url: string | null }>(sql`
    SELECT message_id AS id, type, created_at AS at, url FROM (SELECT e.*, row_number() OVER (PARTITION BY message_id ORDER BY created_at DESC) AS nr FROM events e
      WHERE message_id IN (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}) AND type IN ('open', 'click') AND NOT is_bot) e WHERE nr <= 20 ORDER BY created_at DESC`) : { rows: [] };
  return {
    totals: totals.rows[0], services: services.rows, links: links.rows, total: count.rows[0]?.n ?? 0,
    rows: rows.rows.map((r): TrackRow => ({ ...r, at: new Date(r.at), events: events.rows.filter((e) => e.id === r.id).map((e) => ({ type: e.type, at: new Date(e.at).toISOString(), url: e.url })) })),
  };
}

/** Far fewer people of this mail service open than everywhere else: the emails may land in its spam folder. */
export function looksLikeSpam(s: Totals, all: Totals): boolean {
  const rest = { tracked: all.tracked - s.tracked, opened: all.opened - s.opened };
  if (s.tracked < 20 || rest.tracked < 20) return s.tracked >= 50 && s.opened / s.tracked < 0.05;
  return s.opened / s.tracked < (rest.opened / rest.tracked) * 0.4 || s.opened / s.tracked < 0.03;
}
