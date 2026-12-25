import "server-only";
// The Birdeye view's table: every business of the viewer with its Google numbers, reviews, map rank, audit and what
// waits to be done. A member gets only their own businesses, and to-dos only for the tools they have.
import { and, desc, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { owned, type Viewer } from "@/lib/scope";
import type { ToolKey } from "@/lib/tools";
import { listBusinesses } from "../businesses";
import { cleanSaved, MAX_SAVED } from "./filters";
import { isProblem, STATUS, type AlertKind, type BirdRow, type Days, type GoogleStatus, type Nums, type SavedFilter, type Todo } from "./types";

type Facts = {
  id: string; source: string | null; rating: number | null; total: number | null; review_error: string | null; unreplied: number; low: number; notes: number;
  posts_wait: number; posts_fix: number; audit_id: string | null; audit_score: number | null; audit_at: string | Date | null; fixes: number;
  linked: boolean; conn_error: string | null; status: GoogleStatus | null; since: string | Date | null; checked_at: string | Date | null;
};
type Sums = Record<"now_views" | "now_calls" | "now_website" | "now_directions" | "was_views" | "was_calls" | "was_website" | "was_directions", number> & { client_id: string; earlier: boolean };

const iso = (d: string | Date | null) => (d ? new Date(d).toISOString() : null);
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** The parts that are one row per business. */
async function facts(ids: string[]): Promise<Map<string, Facts>> {
  const r = await db.execute<Facts>(sql`
    SELECT g.id, i.source, i.average_rating::float8 AS rating, i.total, i.last_error AS review_error,
      coalesce(rv.unreplied, 0)::int AS unreplied, coalesce(rv.low, 0)::int AS low,
      (SELECT count(*)::int FROM gmb_review_notes n WHERE n.client_id = g.id AND n.read_at IS NULL) AS notes,
      coalesce(p.wait, 0)::int AS posts_wait, coalesce(p.fix, 0)::int AS posts_fix,
      a.id AS audit_id, a.score AS audit_score, a.created_at AS audit_at,
      (SELECT count(*)::int FROM gmb_issues x WHERE x.audit_id = a.id AND x.status = 'open') AS fixes,
      (l.location_name IS NOT NULL) AS linked, l.last_error AS conn_error,
      h.status, h.since, h.checked_at
    FROM gmb_clients g
    LEFT JOIN gmb_review_inboxes i ON i.client_id = g.id
    LEFT JOIN LATERAL (SELECT count(*) AS unreplied, count(*) FILTER (WHERE r.stars BETWEEN 1 AND 3) AS low
      FROM gmb_reviews r WHERE r.client_id = g.id AND r.source = i.source AND r.deleted_at IS NULL AND r.reply = '') rv ON true
    LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE x.status = 'draft' AND x.source = 'plan' AND x.scheduled_at > now() AND x.returned_at IS NULL) AS wait,
        count(*) FILTER (WHERE x.status IN ('due', 'failed') OR (x.status = 'draft' AND x.returned_at IS NOT NULL)) AS fix
      FROM gmb_posts x WHERE x.client_id = g.id) p ON true
    LEFT JOIN LATERAL (SELECT x.id, x.score, x.created_at FROM gmb_audits x WHERE x.client_id = g.id AND x.status = 'done' ORDER BY x.created_at DESC LIMIT 1) a ON true
    LEFT JOIN LATERAL (SELECT x.location_name, c.last_error FROM gbp_locations x JOIN gbp_connections c ON c.id = x.connection_id
      WHERE x.client_id = g.id AND x.removed_at IS NULL ORDER BY x.created_at LIMIT 1) l ON true
    LEFT JOIN gbp_health h ON h.client_id = g.id AND h.location_name = l.location_name
    WHERE g.id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
  return new Map(r.rows.map((x) => [x.id, x]));
}

/** The window's numbers and the ones before it. Each profile's window ends on the last day Google has filled in. */
async function sums(ids: string[], days: Days): Promise<Map<string, Sums>> {
  if (!ids.length) return new Map();
  const cols = [["views", sql`d.search + d.maps`], ["calls", sql`d.calls`], ["website", sql`d.website`], ["directions", sql`d.directions`]] as const;
  const pick = sql.join(cols.flatMap(([k, v]) => [
    sql`coalesce(sum(${v}) FILTER (WHERE d.day > e.last - ${days}::int AND d.day <= e.last), 0)::int AS ${sql.identifier(`now_${k}`)}`,
    sql`coalesce(sum(${v}) FILTER (WHERE d.day > e.last - ${days * 2}::int AND d.day <= e.last - ${days}::int), 0)::int AS ${sql.identifier(`was_${k}`)}`,
  ]), sql`, `);
  const r = await db.execute<Sums>(sql`
    WITH e AS (
      SELECT client_id, min(day) AS first, greatest(max(day) FILTER (WHERE search + maps + calls + website + directions > 0), current_date - 7) AS last
      FROM gbp_daily WHERE client_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}) GROUP BY client_id)
    SELECT e.client_id, bool_or(e.first <= e.last - ${days * 2 - 1}::int) AS earlier, ${pick}
    FROM e JOIN gbp_daily d ON d.client_id = e.client_id GROUP BY e.client_id`);
  return new Map(r.rows.map((x) => [x.client_id, x]));
}

function todoOf(f: Facts, id: string, has: (k: ToolKey) => boolean): Todo[] {
  const out: Todo[] = [];
  const add = (level: Todo["level"], text: string, href: string) => out.push({ level, text, href });
  if (f.linked && isProblem(f.status)) add("bad", `Google: ${STATUS[f.status].label.toLowerCase()}`, "/gmb/birdeye?tab=alerts");
  if (f.linked && f.conn_error) add("bad", "Connect its Google account again", "/gmb/businesses/google");
  if (has("gmb_reviews")) {
    if (f.low) add("bad", `Answer ${many(f.low, "review", "reviews")} of 1 to 3 stars`, `/gmb/reviews/${id}`);
    if (f.unreplied > f.low) add("warn", `Answer ${many(f.unreplied - f.low, "other review", "other reviews")}`, `/gmb/reviews/${id}`);
    if (f.review_error) add("warn", "Its reviews could not be read last time", `/gmb/reviews/${id}`);
  }
  if (has("gmb_get_reviews") && f.notes) add("warn", `Read ${many(f.notes, "private note", "private notes")} from customers`, `/gmb/get-reviews/${id}`);
  if (has("gmb_posts")) {
    if (f.posts_fix) add("bad", `${many(f.posts_fix, "post needs", "posts need")} you`, `/gmb/posts/${id}`);
    if (f.posts_wait) add("warn", `Approve ${many(f.posts_wait, "planned post", "planned posts")}`, `/gmb/posts/${id}`);
  }
  if (has("gmb_audit") && f.fixes && f.audit_id) add("warn", `${many(f.fixes, "fix", "fixes")} open from the audit`, `/gmb/audit/report/${f.audit_id}`);
  return out.sort((a, b) => Number(b.level === "bad") - Number(a.level === "bad"));
}

export async function listBirdRows(viewer: Viewer, tools: readonly ToolKey[], days: Days, o: { q?: string; workspace?: string } = {}): Promise<{ rows: BirdRow[]; capped: boolean; more: boolean; total: number }> {
  const { businesses, capped, more, total } = await listBusinesses(viewer, o), page = { capped, more, total };
  const ids = businesses.map((b) => b.id);
  if (!ids.length) return { rows: [], ...page };
  const f = await facts(ids);
  const n = await sums(ids.filter((id) => f.get(id)?.linked), days);
  const has = (k: ToolKey) => tools.includes(k);
  const rows = businesses.flatMap((b): BirdRow[] => {
    const x = f.get(b.id), s = n.get(b.id);
    if (!x) return []; // deleted a moment ago
    const nums = (k: "now" | "was"): Nums => ({ views: s![`${k}_views`], calls: s![`${k}_calls`], website: s![`${k}_website`], directions: s![`${k}_directions`] });
    return [{
      id: b.id, name: b.name, sub: b.category || b.city || b.address, photo: b.photo ?? "", owner: b.ownerId, ownerName: b.ownerName,
      google: x.linked ? { status: x.status, since: iso(x.since), checkedAt: iso(x.checked_at) } : null,
      now: s ? nums("now") : null, before: s?.earlier ? nums("was") : null,
      rating: x.rating ?? b.rating, reviews: x.total ?? b.reviews, unreplied: x.source ? x.unreplied : null,
      map: b.map ? { scanId: b.map.scanId, avg: b.map.avgRank, keyword: b.map.keywords[0] ?? "", more: Math.max(0, b.map.keywords.length - 1), at: new Date(b.map.at).toISOString() } : null,
      audit: x.audit_score != null && x.audit_at ? { score: x.audit_score, at: iso(x.audit_at)! } : null,
      checked: !!(x.source || x.audit_id || x.linked), todo: todoOf(x, b.id, has),
    }];
  });
  return { rows, ...page };
}

// ---------- alerts ----------

export type AlertNow = { id: string; name: string; owner: string | null; status: GoogleStatus; since: Date | null };
export type AlertLine = { id: string; clientId: string; name: string; owner: string | null; kind: AlertKind; title: string; detail: string; at: Date };

export async function listAlerts(viewer: Viewer, days: number): Promise<{ now: AlertNow[]; history: AlertLine[]; watched: number }> {
  const C = t.gmbClients, H = t.gbpHealth, A = t.gbpAlerts, L = t.gbpLocations;
  const [[watched], now, history] = await Promise.all([
    db.select({ n: sql<number>`count(distinct ${L.clientId})::int` }).from(L).innerJoin(C, eq(C.id, L.clientId)).where(and(isNull(L.removedAt), owned(viewer, C.createdBy))),
    // the problems first, so the limit never hides one behind the healthy profiles
    db.selectDistinctOn([C.id], { id: C.id, name: C.name, owner: C.createdBy, status: H.status, since: H.since })
      .from(H).innerJoin(C, eq(C.id, H.clientId)).innerJoin(L, and(eq(L.clientId, C.id), eq(L.locationName, H.locationName), isNull(L.removedAt)))
      .where(and(ne(H.status, "ok"), owned(viewer, C.createdBy))).orderBy(C.id, L.createdAt).limit(500),
    db.select({ id: A.id, clientId: C.id, name: C.name, owner: C.createdBy, kind: A.kind, title: A.title, detail: A.detail, at: A.createdAt })
      .from(A).innerJoin(C, eq(C.id, A.clientId))
      .where(and(owned(viewer, C.createdBy), gte(A.createdAt, sql`now() - make_interval(days => ${days})`))).orderBy(desc(A.createdAt)).limit(500),
  ]);
  return {
    now: now.flatMap(({ status, ...x }) => (isProblem(status) ? [{ ...x, status }] : [])).sort((a, b) => STATUS[b.status].rank - STATUS[a.status].rank || a.name.localeCompare(b.name)),
    history, watched: watched.n,
  };
}

// ---------- saved filters ----------

export async function savedFilters(userId: string): Promise<SavedFilter[]> {
  const [r] = await db.select({ f: t.birdeyeFilters.filters }).from(t.birdeyeFilters).where(eq(t.birdeyeFilters.userId, userId)).limit(1);
  return (r?.f ?? []).map(cleanSaved).filter((x): x is SavedFilter => !!x);
}

export async function saveFilters(userId: string, raw: unknown): Promise<SavedFilter[]> {
  if (!Array.isArray(raw) || raw.length > MAX_SAVED) throw new Error(`You can save up to ${MAX_SAVED} filters. Delete one first.`);
  const filters = raw.map(cleanSaved).filter((x): x is SavedFilter => !!x);
  if (filters.length !== raw.length) throw new Error("This filter is not complete. Check its name and numbers.");
  if (new Set(filters.map((f) => f.name.toLowerCase())).size !== filters.length) throw new Error("There is already a filter with that name.");
  await db.insert(t.birdeyeFilters).values({ userId, filters }).onConflictDoUpdate({ target: t.birdeyeFilters.userId, set: { filters, updatedAt: new Date() } });
  return filters;
}
