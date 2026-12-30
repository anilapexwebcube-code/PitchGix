// The numbers of the main dashboard: every tool the user has, in one query. A member's numbers cover only
// their own data; an admin's cover everyone's, or only their own when they pick "Mine" (they are then a
// viewer with the member role). A tool the user does not have is never counted.
import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { isAdmin, type Viewer } from "./scope";
import { getSettings } from "./settings";
import { ALL_TOOLS, hasBusinesses, type ToolKey } from "./tools";
import { needsReplySql } from "./inbox-queries";

const KEYS = [
  "businesses", "businessesNew", "reviews", "reviewsNew", "rating", "toAnswer", "lowToAnswer", "drafts",
  "postsPlanned", "postsWaiting", "postsAttention", "posted", "asked", "customers", "notes",
  "audits", "auditsBefore", "auditsAll", "scans", "scansBefore", "scansAll", "deeps", "deepsBefore", "deepsAll", "crawls", "crawlsBefore",
  "sites", "sitesPoor", "leadsWaiting", "leadsNew", "campaigns", "mailboxesBroken", "googleBroken", "rankSites", "rankUnread",
  "linksActive", "linksWaiting", "linksApproved", "linksRejected", "linksLate", "linksPosted", "creditAsks", "packagesUnpaid",
] as const;
export type Counts = Record<(typeof KEYS)[number], number>;

/** A health score below this counts as poor, as on the Site audit page. */
export const POOR_SITE = 80;

/** Numbers over the same rows, read in one pass: each is a count (or `agg`) of the rows that match `when`. */
type Group = { from: SQL; nums: Partial<Record<keyof Counts, SQL | { agg: SQL }>> };

/** The numbers, grouped by the rows they read. `v.id` may also be a column of an outer query, to count for many users at once. */
async function groups(v: { id: string | SQL; role: Viewer["role"] }, tools: readonly ToolKey[], since: Date, before: Date): Promise<Group[]> {
  const has = (k: ToolKey) => tools.includes(k), all = sql`true`;
  const own = (column: string) => (v.role === "admin" ? sql`` : sql`AND ${sql.raw(column)} = ${v.id}`);
  const out: Group[] = [], add = (from: SQL, nums: Group["nums"]) => { out.push({ from, nums }); };
  const g = sql`JOIN gmb_clients g ON g.id = x.client_id ${own("g.created_by")}`;
  const now = sql`x.created_at >= ${since}`, prev = sql`x.created_at >= ${before} AND x.created_at < ${since}`;

  if (hasBusinesses(tools)) {
    add(sql`gmb_clients g WHERE true ${own("g.created_by")}`, { businesses: all, businessesNew: sql`g.created_at >= ${since}` });
    add(sql`gbp_connections c WHERE c.last_error IS NOT NULL ${own("c.owner_id")}`, { googleBroken: all });
  }
  if (has("gmb_reviews")) {
    // only the source each inbox reads now, as in the Reviews tool
    add(sql`gmb_reviews x JOIN gmb_review_inboxes i ON i.client_id = x.client_id AND i.source = x.source ${g} WHERE x.deleted_at IS NULL`, {
      reviews: all, reviewsNew: sql`x.reviewed_at >= ${since}`, rating: { agg: sql`avg(nullif(x.stars, 0))` },
      toAnswer: sql`x.reply = ''`, lowToAnswer: sql`x.reply = '' AND x.stars BETWEEN 1 AND 3`,
    });
    add(sql`gmb_review_drafts x ${g} WHERE x.status = 'waiting'`, { drafts: all });
  }
  if (has("gmb_posts")) {
    // the same three groups as the Posts calendar
    add(sql`gmb_posts x ${g} WHERE true`, {
      postsPlanned: sql`x.status = 'scheduled'`,
      postsWaiting: sql`x.status = 'draft' AND x.source = 'plan' AND x.scheduled_at > now() AND x.returned_at IS NULL`,
      postsAttention: sql`(x.status IN ('due', 'failed') OR (x.status = 'draft' AND x.returned_at IS NOT NULL))`,
      posted: sql`x.status = 'posted' AND x.posted_at >= ${since}`,
    });
  }
  if (has("gmb_get_reviews")) {
    add(sql`gmb_review_requests x ${g} WHERE x.status = 'sent' AND ${now}`, { asked: all });
    add(sql`gmb_review_customers x ${g} WHERE true`, { customers: all });
    add(sql`gmb_review_notes x ${g} WHERE x.read_at IS NULL`, { notes: all });
  }
  // a deep audit runs a profile audit and a map scan of its own: those are not counted a second time
  if (has("gmb_audit")) add(sql`gmb_audits x ${g} WHERE NOT EXISTS (SELECT 1 FROM gmb_deep_audits d WHERE d.audit_id = x.id)`, { auditsAll: all, audits: now, auditsBefore: prev });
  if (has("gmb_grid_scan")) add(sql`grid_scans x WHERE NOT EXISTS (SELECT 1 FROM gmb_deep_audits d WHERE d.scan_id = x.id) ${own("x.created_by")}`, { scansAll: all, scans: now, scansBefore: prev });
  if (has("gmb_deep_audit")) add(sql`gmb_deep_audits x WHERE true ${own("x.created_by")}`, { deepsAll: all, deeps: now, deepsBefore: prev });
  if (has("gmb_site_audit")) {
    add(sql`site_projects p WHERE true ${own("p.created_by")}`, { sites: all });
    add(sql`site_runs x JOIN site_projects p ON p.id = x.project_id ${own("p.created_by")} WHERE x.created_at >= ${before}`, { crawls: now, crawlsBefore: prev });
    add(sql`site_projects p JOIN LATERAL (SELECT r.score FROM site_runs r WHERE r.project_id = p.id AND r.status = 'done' ORDER BY r.created_at DESC LIMIT 1) r ON true
      WHERE r.score < ${POOR_SITE} ${own("p.created_by")}`, { sitesPoor: all });
  }
  if (has("gmb_rank_alerts")) {
    add(sql`rank_trackers x WHERE true ${own("x.owner_id")}`, { rankSites: all });
    add(sql`rank_alerts x WHERE x.read_at IS NULL ${own("x.owner_id")}`, { rankUnread: all });
  }
  if (has("gmb_audit_widget")) {
    add(sql`audit_requests x JOIN audit_widgets w ON w.id = x.widget_id WHERE (x.stage IN ('pending', 'queued', 'failed') OR (x.stage = 'ready' AND NOT w.auto_send_report)) ${own("x.owner_id")}`, { leadsWaiting: all });
    add(sql`audit_requests x WHERE x.stage <> 'blocked' AND ${now} ${own("x.owner_id")}`, { leadsNew: all });
  }
  if (has("outreach")) {
    add(sql`campaigns c WHERE c.status = 'active' ${own("c.owner_id")}`, { campaigns: all });
    add(sql`mailboxes m WHERE m.status = 'error' ${own("m.owner_id")}`, { mailboxesBroken: all });
  }
  if (has("link_building")) {
    add(sql`link_campaigns c WHERE true ${own("c.owner_id")}`, {
      linksActive: sql`c.status = 'active'`, linksWaiting: sql`c.status IN ('submitted', 'review')`, linksApproved: sql`c.status = 'approved'`, linksRejected: sql`c.status = 'rejected'`,
    });
    add(sql`link_credit_asks x WHERE x.status = 'pending' ${own("x.user_id")}`, { creditAsks: all });
    // not in the minutes between the day it is due and the first try to charge the card
    if (v.role === "admin") add(sql`credit_accounts x WHERE x.package IS NOT NULL AND x.renews AND x.paid_until <= now()
      AND EXISTS (SELECT 1 FROM credit_orders o WHERE o.account_id = x.id AND o.kind = 'renew' AND o.status = 'failed' AND o.created_at >= x.paid_until)`, { packagesUnpaid: all });
    // the same "late" as on the Link Building pages, in the workspace time zone
    add(sql`link_activities x JOIN link_campaigns c ON c.id = x.campaign_id ${own("c.owner_id")} WHERE true`, {
      linksLate: sql`c.status = 'active' AND x.source = 'plan' AND x.status = 'planned' AND x.due_on < (now() AT TIME ZONE ${(await getSettings()).timezone || "UTC"})::date`,
      linksPosted: sql`x.status = 'posted' AND x.posted_at >= ${since}`,
    });
  }
  return out;
}

/** What waits for a person, as the dashboard's "Needs you" lists it. */
const WAITS: (keyof Counts)[] = ["mailboxesBroken", "googleBroken", "leadsWaiting", "toAnswer", "drafts", "postsAttention", "postsWaiting", "notes", "sitesPoor", "linksRejected"];

/** How much waits for the user whose id is in `id` (a column of an outer query), over every tool. */
export async function waitingCount(id: SQL): Promise<SQL> {
  const who = { id, role: "member" as const }, now = new Date(), waits: SQL[] = [needsReplySql(who)];
  for (const { from, nums } of await groups(who, ALL_TOOLS, now, now)) {
    for (const k of WAITS) { const when = nums[k]; if (when && !("agg" in when)) waits.push(sql`SELECT count(*) FROM ${from} AND ${when}`); }
  }
  return sql`(${sql.join(waits.map((x) => sql`(${x})`), sql` + `)})`;
}

/**
 * `adminLinks`: an admin who looks at one user's numbers still gets every user's link campaigns that wait for an
 * admin (to approve, to start, late), every credit request, and packages that were not paid.
 */
export async function dashboardCounts(v: Viewer, tools: readonly ToolKey[], since: Date, before: Date, o: { adminLinks?: boolean } = {}): Promise<Counts> {
  const q = await groups(v, tools, since, before);
  if (o.adminLinks && !isAdmin(v)) {
    const waits = ["linksWaiting", "linksApproved", "linksLate", "creditAsks", "packagesUnpaid"] as const;
    for (const { from, nums } of await groups({ id: v.id, role: "admin" }, tools.filter((x) => x === "link_building"), since, before)) {
      const kept = waits.filter((k) => nums[k]);
      if (kept.length) q.push({ from, nums: Object.fromEntries(kept.map((k) => [k, nums[k]])) }); // later groups win
    }
  }
  const row: Record<string, number | string | null> = {};
  if (q.length) {
    const r = await db.execute<Record<string, typeof row>>(sql`SELECT ${sql.join(q.map(({ from, nums }, i) => sql`(SELECT row_to_json(y) FROM (SELECT ${
      sql.join(Object.entries(nums).map(([k, n]) => ("agg" in n ? sql`${n.agg}::float8 AS ${sql.identifier(k)}` : sql`count(*) FILTER (WHERE ${n}) AS ${sql.identifier(k)}`)), sql`, `)
    } FROM ${from}) y) AS ${sql.identifier(`g${i}`)}`), sql`, `)}`);
    for (let i = 0; i < q.length; i++) Object.assign(row, r.rows[0][`g${i}`]);
  }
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
