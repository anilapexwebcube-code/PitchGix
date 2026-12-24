// The numbers of the main dashboard: every tool the user has, in one query. A member's numbers cover only
// their own data; an admin's cover everyone's, or only their own when they pick "Mine" (they are then a
// viewer with the member role). A tool the user does not have is never counted.
import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { isAdmin, type Viewer } from "./scope";
import { getSettings } from "./settings";
import { hasBusinesses, type ToolKey } from "./tools";

const KEYS = [
  "businesses", "businessesNew", "reviews", "reviewsNew", "rating", "toAnswer", "lowToAnswer", "drafts",
  "postsPlanned", "postsWaiting", "postsAttention", "posted", "asked", "customers", "notes",
  "audits", "auditsBefore", "auditsAll", "scans", "scansBefore", "scansAll", "deeps", "deepsBefore", "deepsAll", "crawls", "crawlsBefore",
  "sites", "sitesPoor", "leadsWaiting", "leadsNew", "campaigns", "mailboxesBroken", "googleBroken",
  "linksActive", "linksWaiting", "linksApproved", "linksRejected", "linksLate", "linksPosted",
] as const;
export type Counts = Record<(typeof KEYS)[number], number>;

/** A health score below this counts as poor, as on the Site audit page. */
export const POOR_SITE = 80;

export async function dashboardCounts(v: Viewer, tools: readonly ToolKey[], since: Date, before: Date): Promise<Counts> {
  const has = (k: ToolKey) => tools.includes(k);
  const own = (column: string) => (isAdmin(v) ? sql`` : sql`AND ${sql.raw(column)} = ${v.id}`);
  const q: Partial<Record<keyof Counts, SQL>> = {};
  const g = sql`JOIN gmb_clients g ON g.id = x.client_id ${own("g.created_by")}`;
  const now = sql`x.created_at >= ${since}`, prev = sql`x.created_at >= ${before} AND x.created_at < ${since}`;

  if (hasBusinesses(tools)) {
    q.businesses = sql`SELECT count(*) FROM gmb_clients g WHERE true ${own("g.created_by")}`;
    q.businessesNew = sql`SELECT count(*) FROM gmb_clients g WHERE g.created_at >= ${since} ${own("g.created_by")}`;
    q.googleBroken = sql`SELECT count(*) FROM gbp_connections c WHERE c.last_error IS NOT NULL ${own("c.owner_id")}`;
  }
  if (has("gmb_reviews")) {
    // only the source each inbox reads now, as in the Reviews tool
    const from = sql`FROM gmb_reviews x JOIN gmb_review_inboxes i ON i.client_id = x.client_id AND i.source = x.source ${g} WHERE x.deleted_at IS NULL`;
    q.reviews = sql`SELECT count(*) ${from}`;
    q.reviewsNew = sql`SELECT count(*) ${from} AND x.reviewed_at >= ${since}`;
    q.rating = sql`SELECT avg(nullif(x.stars, 0)) ${from}`;
    q.toAnswer = sql`SELECT count(*) ${from} AND x.reply = ''`;
    q.lowToAnswer = sql`SELECT count(*) ${from} AND x.reply = '' AND x.stars BETWEEN 1 AND 3`;
    q.drafts = sql`SELECT count(*) FROM gmb_review_drafts x ${g} WHERE x.status = 'waiting'`;
  }
  if (has("gmb_posts")) {
    // the same three groups as the Posts calendar
    const from = sql`FROM gmb_posts x ${g} WHERE`;
    q.postsPlanned = sql`SELECT count(*) ${from} x.status = 'scheduled'`;
    q.postsWaiting = sql`SELECT count(*) ${from} x.status = 'draft' AND x.source = 'plan' AND x.scheduled_at > now() AND x.returned_at IS NULL`;
    q.postsAttention = sql`SELECT count(*) ${from} (x.status IN ('due', 'failed') OR (x.status = 'draft' AND x.returned_at IS NOT NULL))`;
    q.posted = sql`SELECT count(*) ${from} x.status = 'posted' AND x.posted_at >= ${since}`;
  }
  if (has("gmb_get_reviews")) {
    q.asked = sql`SELECT count(*) FROM gmb_review_requests x ${g} WHERE x.status = 'sent' AND ${now}`;
    q.customers = sql`SELECT count(*) FROM gmb_review_customers x ${g}`;
    q.notes = sql`SELECT count(*) FROM gmb_review_notes x ${g} WHERE x.read_at IS NULL`;
  }
  // a deep audit runs a profile audit and a map scan of its own: those are not counted a second time
  if (has("gmb_audit")) {
    const from = sql`FROM gmb_audits x ${g} WHERE NOT EXISTS (SELECT 1 FROM gmb_deep_audits d WHERE d.audit_id = x.id)`;
    q.auditsAll = sql`SELECT count(*) ${from}`;
    q.audits = sql`SELECT count(*) ${from} AND ${now}`;
    q.auditsBefore = sql`SELECT count(*) ${from} AND ${prev}`;
  }
  if (has("gmb_grid_scan")) {
    const from = sql`FROM grid_scans x WHERE NOT EXISTS (SELECT 1 FROM gmb_deep_audits d WHERE d.scan_id = x.id) ${own("x.created_by")}`;
    q.scansAll = sql`SELECT count(*) ${from}`;
    q.scans = sql`SELECT count(*) ${from} AND ${now}`;
    q.scansBefore = sql`SELECT count(*) ${from} AND ${prev}`;
  }
  if (has("gmb_deep_audit")) {
    const from = sql`FROM gmb_deep_audits x WHERE true ${own("x.created_by")}`;
    q.deepsAll = sql`SELECT count(*) ${from}`;
    q.deeps = sql`SELECT count(*) ${from} AND ${now}`;
    q.deepsBefore = sql`SELECT count(*) ${from} AND ${prev}`;
  }
  if (has("gmb_site_audit")) {
    const from = sql`FROM site_runs x JOIN site_projects p ON p.id = x.project_id ${own("p.created_by")} WHERE`;
    q.sites = sql`SELECT count(*) FROM site_projects p WHERE true ${own("p.created_by")}`;
    q.crawls = sql`SELECT count(*) ${from} ${now}`;
    q.crawlsBefore = sql`SELECT count(*) ${from} ${prev}`;
    q.sitesPoor = sql`SELECT count(*) FROM site_projects p JOIN LATERAL (SELECT r.score FROM site_runs r WHERE r.project_id = p.id AND r.status = 'done' ORDER BY r.created_at DESC LIMIT 1) r ON true
      WHERE r.score < ${POOR_SITE} ${own("p.created_by")}`;
  }
  if (has("gmb_audit_widget")) {
    q.leadsWaiting = sql`SELECT count(*) FROM audit_requests x JOIN audit_widgets w ON w.id = x.widget_id WHERE (x.stage IN ('pending', 'queued', 'failed') OR (x.stage = 'ready' AND NOT w.auto_send_report)) ${own("x.owner_id")}`;
    q.leadsNew = sql`SELECT count(*) FROM audit_requests x WHERE x.stage <> 'blocked' AND ${now} ${own("x.owner_id")}`;
  }
  if (has("outreach")) {
    q.campaigns = sql`SELECT count(*) FROM campaigns c WHERE c.status = 'active' ${own("c.owner_id")}`;
    q.mailboxesBroken = sql`SELECT count(*) FROM mailboxes m WHERE m.status = 'error' ${own("m.owner_id")}`;
  }
  if (has("link_building")) {
    const campaigns = sql`SELECT count(*) FROM link_campaigns c WHERE true ${own("c.owner_id")} AND`;
    const links = sql`SELECT count(*) FROM link_activities x JOIN link_campaigns c ON c.id = x.campaign_id ${own("c.owner_id")} WHERE`;
    q.linksActive = sql`${campaigns} c.status = 'active'`;
    q.linksWaiting = sql`${campaigns} c.status IN ('submitted', 'review')`;
    q.linksApproved = sql`${campaigns} c.status = 'approved'`;
    q.linksRejected = sql`${campaigns} c.status = 'rejected'`;
    // the same "late" as on the Link Building pages, in the workspace time zone
    q.linksLate = sql`${links} c.status = 'active' AND x.source = 'plan' AND x.status = 'planned' AND x.due_on < (now() AT TIME ZONE ${(await getSettings()).timezone || "UTC"})::date`;
    q.linksPosted = sql`${links} x.status = 'posted' AND x.posted_at >= ${since}`;
  }

  const asked = Object.entries(q) as [string, SQL][];
  const row = asked.length
    ? (await db.execute<Record<string, number | string | null>>(sql`SELECT ${sql.join(asked.map(([k, s]) => sql`(${s})::float8 AS ${sql.identifier(k)}`), sql`, `)}`)).rows[0]
    : {};
  return Object.fromEntries(KEYS.map((k) => [k, Number(row[k] ?? 0)])) as Counts;
}

export type Upcoming = { kind: "post" | "scan" | "ask"; id: string; at: Date; business: string; text: string; href: string };

/** What PitchGix does on its own next: planned posts, scheduled map scans and review request emails, soonest first. */
export async function comingUp(v: Viewer, tools: readonly ToolKey[], limit: number): Promise<Upcoming[]> {
  const own = (column: string) => (isAdmin(v) ? sql`` : sql`AND ${sql.raw(column)} = ${v.id}`);
  const parts: SQL[] = [];
  if (tools.includes("gmb_posts")) parts.push(sql`(SELECT 'post' AS kind, x.id::text AS id, x.scheduled_at AS at, g.name AS business, left(x.text, 90) AS text, g.id::text AS target
    FROM gmb_posts x JOIN gmb_clients g ON g.id = x.client_id WHERE x.status = 'scheduled' AND x.scheduled_at > now() ${own("g.created_by")} ORDER BY x.scheduled_at LIMIT ${limit})`);
  if (tools.includes("gmb_grid_scan")) parts.push(sql`(SELECT 'scan', x.id::text, x.next_run_at, coalesce(x.config->'business'->>'name', ''), '', ''
    FROM grid_schedules x WHERE x.active AND x.next_run_at > now() ${own("x.created_by")} ORDER BY x.next_run_at LIMIT ${limit})`);
  // one line per business, however many customers are next
  if (tools.includes("gmb_get_reviews")) parts.push(sql`(SELECT 'ask', g.id::text, min(x.next_at), g.name, count(*)::text, g.id::text
    FROM gmb_review_customers x JOIN gmb_clients g ON g.id = x.client_id JOIN gmb_review_asks a ON a.client_id = g.id
    WHERE a.enabled AND x.status IN ('new', 'asked') AND x.next_at > now() ${own("g.created_by")} GROUP BY g.id, g.name ORDER BY 3 LIMIT ${limit})`);
  if (!parts.length) return [];
  const r = await db.execute<{ kind: Upcoming["kind"]; id: string; at: string | Date; business: string; text: string; target: string }>(sql`SELECT * FROM (${sql.join(parts, sql` UNION ALL `)}) u(kind, id, at, business, text, target) ORDER BY u.at LIMIT ${limit}`);
  return r.rows.map((x) => ({
    kind: x.kind, id: x.id, at: new Date(x.at), business: x.business,
    text: x.kind === "post" ? x.text : x.kind === "scan" ? "Scheduled map rank scan" : `${x.text} review ${x.text === "1" ? "request" : "requests"} by email`,
    href: x.kind === "post" ? `/gmb/posts/${x.target}` : x.kind === "scan" ? "/gmb/grid-scan?tab=scheduled" : `/gmb/get-reviews/${x.target}`,
  }));
}
