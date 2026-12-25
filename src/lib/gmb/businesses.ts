// The Businesses hub: every business a user looks after, with its grid scans, audits and schedules.
//
// A business is a gmb_clients row. Grid scans and schedules keep the business inside their settings,
// so they are joined to a business by Google's IDs (see business-match.ts), never by a column, and only
// with the business's own owner: an admin who sees everyone's data still sees each user's scans under
// that user's own businesses.
import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { owned, type Viewer } from "@/lib/scope";
import { keywordTrends, listingIds, listingIndex, listingKey, overallMapScore, type GridShapeKey, type KeywordRun, type ListingIds } from "./business-match";
import { gridLabel } from "./grid/geo";
import { pickClients } from "./pick";
import type { GridBusiness, GridShape, Unit } from "./grid/types";

const SCAN_LIMIT = 3000;

type ScanRow = {
  id: string; status: "running" | "done"; at: Date; finishedAt: Date | null; scheduleId: string | null; owner: string | null;
  biz: GridBusiness; keywords: string[]; grid: GridShapeKey; label: string;
};

/** The small parts of the user's scans: never the points or results. */
async function scanRows(viewer: Viewer, ownerIs?: string | null, owners?: string[]): Promise<ScanRow[]> {
  const c = t.gridScans.config;
  return db.select({
    id: t.gridScans.id, status: t.gridScans.status, at: t.gridScans.createdAt, finishedAt: t.gridScans.finishedAt,
    scheduleId: t.gridScans.scheduleId, owner: t.gridScans.createdBy,
    biz: sql<GridBusiness>`${c}->'business'`,
    keywords: sql<string[]>`${c}->'keywords'`,
    grid: sql<GridShapeKey & { unit: Unit }>`jsonb_build_object('size', ${c}->'size', 'spacingM', ${c}->'spacingM', 'shape', ${c}->'shape', 'unit', ${c}->'unit', 'lat', ${c}->'lat', 'lng', ${c}->'lng', 'points', jsonb_array_length(${c}->'points'))`,
  }).from(t.gridScans)
    .where(and(owned(viewer, t.gridScans.createdBy), ownerIs === undefined ? undefined : ownerIs === null ? sql`${t.gridScans.createdBy} is null` : eq(t.gridScans.createdBy, ownerIs), owners ? inArray(t.gridScans.createdBy, owners) : undefined))
    .orderBy(desc(t.gridScans.createdAt)).limit(SCAN_LIMIT)
    .then((rows) => rows.map((r) => ({ ...r, label: gridLabel({ ...r.grid, shape: r.grid.shape as GridShape, points: new Array<null>(r.grid.points).fill(null) }) })));
}

/** Per keyword of the given scans: the average rank, and how many searched points were in the top 3. */
async function keywordResults(scanIds: string[]) {
  if (!scanIds.length) return [];
  const pts = sql`jsonb_array_elements(${t.gridResults.data}->'points')`;
  return db.select({
    scanId: t.gridResults.scanId, position: t.gridResults.position, keyword: t.gridResults.keyword, avgRank: t.gridResults.avgRank,
    measured: sql<number>`(select count(*) from ${pts} p where (p->>'s')::int = 1)::int`,
    top3: sql<number>`(select count(*) from ${pts} p where (p->>'s')::int = 1 and (p->>'rank')::int <= 3)::int`,
  }).from(t.gridResults).where(inArray(t.gridResults.scanId, scanIds));
}

const ownerKey = (id: string | null) => id ?? "-";

/** The owner's businesses, ready to look up by listing. */
function indexByOwner<T extends { ids: ListingIds; owner: string | null }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const it of items) groups.set(ownerKey(it.owner), [...(groups.get(ownerKey(it.owner)) ?? []), it]);
  const finders = new Map([...groups].map(([k, list]) => [k, listingIndex(list)]));
  return (owner: string | null, ids: ListingIds) => finders.get(ownerKey(owner))?.(ids) ?? null;
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export type BusinessCard = {
  id: string; name: string; city: string; address: string; website: string; ownerId: string | null; ownerName: string | null;
  placeId: string;
  /** Google's ID for the listing ("cid:…" or "pid:…"), empty without one: finds the same listing added by other users */
  listing: string;
  photo: string | undefined; category: string; rating: number | null; reviews: number | null;
  audit: { score: number | null; at: Date; count: number } | null;
  scans: number; schedules: number;
  map: { scanId: string; at: Date; keywords: string[]; score: number | null; avgRank: number | null } | null;
  lastActivity: Date;
};

export type FoundListing = { key: string; scanId: string; biz: GridBusiness; scans: number; at: Date; ownerName: string | null };

export type BusinessList = {
  businesses: BusinessCard[];
  /** scanned but not added; empty when only part of the businesses is loaded, because it would be a guess then */
  found: FoundListing[];
  /** see Picked in pick.ts: with `capped` the search and the workspace are already applied */
  capped: boolean; more: boolean; total: number;
};

/** The viewer's newest businesses (an admin: everyone's), and the listings scanned but not added yet. */
export async function listBusinesses(viewer: Viewer, o: { q?: string; workspace?: string; limit?: number } = {}): Promise<BusinessList> {
  const { ids: picked, ...page } = await pickClients(viewer, o);
  const clients = !picked.length ? [] : await db.select({
    id: t.gmbClients.id, name: t.gmbClients.name, city: t.gmbClients.city, address: t.gmbClients.address, website: t.gmbClients.website,
    placeId: t.gmbClients.placeId, mapsUrl: t.gmbClients.mapsUrl, owner: t.gmbClients.createdBy, createdAt: t.gmbClients.createdAt, ownerName: t.users.name,
  }).from(t.gmbClients).leftJoin(t.users, eq(t.users.id, t.gmbClients.createdBy))
    .where(inArray(t.gmbClients.id, picked)).orderBy(desc(t.gmbClients.updatedAt));

  const ids = clients.map((c) => c.id);
  // everyone's: only the scans of the users whose businesses are on this page
  const only = page.capped && viewer.role === "admin" ? [...new Set(clients.flatMap((c) => (c.owner ? [c.owner] : [])))] : undefined;
  const [audits, scans, schedules] = await Promise.all([
    ids.length ? db.select({
      clientId: t.gmbAudits.clientId,
      score: sql<number | null>`(array_agg(${t.gmbAudits.score} order by ${t.gmbAudits.createdAt} desc) filter (where ${t.gmbAudits.status} = 'done'))[1]`,
      at: sql<Date>`max(${t.gmbAudits.createdAt})`.mapWith(t.gmbAudits.createdAt),
      count: sql<number>`count(*)::int`,
    }).from(t.gmbAudits).where(inArray(t.gmbAudits.clientId, ids)).groupBy(t.gmbAudits.clientId) : [],
    scanRows(viewer, undefined, only),
    db.select({ biz: sql<GridBusiness>`${t.gridSchedules.config}->'business'`, owner: t.gridSchedules.createdBy })
      .from(t.gridSchedules).where(and(owned(viewer, t.gridSchedules.createdBy), eq(t.gridSchedules.active, true), only ? inArray(t.gridSchedules.createdBy, only) : undefined)).limit(SCAN_LIMIT),
  ]);

  const items = clients.map((c) => ({ ...c, ids: listingIds({ placeId: c.placeId, mapsUrl: c.mapsUrl, name: c.name }) }));
  const find = indexByOwner(items);
  const scansOf = new Map<string, ScanRow[]>();
  const loose = new Map<string, ScanRow[]>();
  for (const s of scans) {
    const ids2 = listingIds(s.biz);
    const hit = find(s.owner, ids2);
    if (hit) scansOf.set(hit.id, [...(scansOf.get(hit.id) ?? []), s]);
    else { const k = `${ownerKey(s.owner)}|${listingKey(ids2)}`; loose.set(k, [...(loose.get(k) ?? []), s]); }
  }
  const scheduleCount = new Map<string, number>();
  for (const s of schedules) {
    const hit = find(s.owner, listingIds(s.biz));
    if (hit) scheduleCount.set(hit.id, (scheduleCount.get(hit.id) ?? 0) + 1);
  }

  // the map score comes from the newest finished scan of each business
  const latestDone = new Map<string, ScanRow>();
  for (const [id, list] of scansOf) { const d = list.find((s) => s.status === "done"); if (d) latestDone.set(id, d); }
  const results = await keywordResults([...latestDone.values()].map((s) => s.id));

  const businesses: BusinessCard[] = items.map((c) => {
    const list = scansOf.get(c.id) ?? [], last = list[0], done = latestDone.get(c.id);
    const a = audits.find((x) => x.clientId === c.id);
    const rs = done ? results.filter((r) => r.scanId === done.id) : [];
    const times = [c.createdAt, a?.at, last?.at].filter((d): d is Date => !!d).map((d) => new Date(d).getTime());
    return {
      id: c.id, name: c.name, city: c.city, address: c.address, website: c.website, ownerId: c.owner, ownerName: c.ownerName, placeId: c.ids.placeId ?? "",
      listing: c.ids.cid || c.ids.placeId ? listingKey(c.ids) : "",
      photo: last?.biz.photo, category: last?.biz.category ?? "", rating: last?.biz.rating ?? null, reviews: last?.biz.reviews ?? null,
      audit: a ? { score: a.score, at: a.at, count: a.count } : null,
      scans: list.length, schedules: scheduleCount.get(c.id) ?? 0,
      map: done ? { scanId: done.id, at: done.finishedAt ?? done.at, keywords: done.keywords, score: overallMapScore(rs), avgRank: avg(rs.flatMap((r) => (r.avgRank != null ? [r.avgRank] : []))) } : null,
      lastActivity: new Date(Math.max(...times)),
    };
  }).sort((x, y) => y.lastActivity.getTime() - x.lastActivity.getTime());

  if (page.capped) return { businesses, found: [], ...page };
  const ownerNames = new Map(clients.map((c) => [ownerKey(c.owner), c.ownerName]));
  const needNames = [...loose.values()].map((l) => l[0].owner).filter((o): o is string => !!o && !ownerNames.has(o));
  if (needNames.length) {
    for (const u of await db.select({ id: t.users.id, name: t.users.name }).from(t.users).where(inArray(t.users.id, [...new Set(needNames)]))) ownerNames.set(u.id, u.name);
  }
  const found: FoundListing[] = [...loose.entries()].map(([key, list]) => ({
    key, scanId: list[0].id, biz: list[0].biz, scans: list.length, at: list[0].at, ownerName: ownerNames.get(ownerKey(list[0].owner)) ?? null,
  })).sort((a, b) => b.at.getTime() - a.at.getTime());

  return { businesses, found, ...page };
}

/** For admins: who else has the same Google listings. Place ID to the other users' names. */
export async function alsoAddedBy(viewer: Viewer, rows: BusinessCard[]): Promise<Map<string, { owner: string | null; name: string | null }[]>> {
  const ids = [...new Set(rows.flatMap((b) => (b.placeId ? [b.placeId] : [])))], out = new Map<string, { owner: string | null; name: string | null }[]>();
  if (viewer.role !== "admin" || !ids.length) return out;
  const found = await db.selectDistinct({ placeId: t.gmbClients.placeId, owner: t.gmbClients.createdBy, name: t.users.name }).from(t.gmbClients)
    .leftJoin(t.users, eq(t.users.id, t.gmbClients.createdBy)).where(and(sql`${t.gmbClients.placeId} <> ''`, inArray(t.gmbClients.placeId, ids))).limit(1000);
  for (const { placeId, ...x } of found) out.set(placeId, [...(out.get(placeId) ?? []), x]);
  return out;
}

export type KeywordTrend = ReturnType<typeof keywordTrends>[number];

/** One business with everything about it; null when the viewer may not see it. */
export async function loadBusiness(viewer: Viewer, clientId: string) {
  const [client] = await db.select().from(t.gmbClients).where(and(eq(t.gmbClients.id, clientId), owned(viewer, t.gmbClients.createdBy))).limit(1);
  if (!client) return null;
  const ids = listingIds({ placeId: client.placeId, mapsUrl: client.mapsUrl, name: client.name });
  const mine = listingIndex([{ ids }]);
  const ownerIs = client.createdBy;
  const [allScans, schedules, audits, owner] = await Promise.all([
    scanRows(viewer, ownerIs),
    db.select({ id: t.gridSchedules.id, config: t.gridSchedules.config, rule: t.gridSchedules.rule, active: t.gridSchedules.active, nextRunAt: t.gridSchedules.nextRunAt, lastError: t.gridSchedules.lastError })
      .from(t.gridSchedules).where(and(owned(viewer, t.gridSchedules.createdBy), ownerIs ? eq(t.gridSchedules.createdBy, ownerIs) : sql`${t.gridSchedules.createdBy} is null`))
      .orderBy(desc(t.gridSchedules.active), t.gridSchedules.nextRunAt).limit(500),
    db.select({ id: t.gmbAudits.id, kind: t.gmbAudits.kind, status: t.gmbAudits.status, score: t.gmbAudits.score, at: t.gmbAudits.createdAt, shared: sql<boolean>`${t.gmbAudits.shareToken} is not null` })
      .from(t.gmbAudits).where(eq(t.gmbAudits.clientId, client.id)).orderBy(desc(t.gmbAudits.createdAt)).limit(200),
    ownerIs ? db.select({ name: t.users.name }).from(t.users).where(eq(t.users.id, ownerIs)).limit(1).then((r) => r[0]?.name ?? null) : null,
  ]);
  const scans = allScans.filter((s) => mine(listingIds(s.biz)));
  const plans = schedules.filter((s) => mine(listingIds(s.config.business)));

  const done = scans.filter((s) => s.status === "done");
  const results = await keywordResults(done.slice(0, 200).map((s) => s.id));
  const runs: KeywordRun[] = results.map((r) => {
    const s = done.find((x) => x.id === r.scanId)!;
    return { scanId: s.id, at: new Date(s.finishedAt ?? s.at), keyword: r.keyword, grid: s.grid, top3: r.top3, measured: r.measured, avgRank: r.avgRank };
  });
  const trends = keywordTrends(runs);
  const latestScan = done[0] ?? null;
  const latestRuns = latestScan ? runs.filter((r) => r.scanId === latestScan.id) : [];
  // "since you added": every keyword that has an earlier run on the same grid, latest against first
  const compared = trends.filter((x) => x.first);
  return {
    client, ownerName: owner, ids,
    listing: (scans[0]?.biz ?? null) as GridBusiness | null,
    scans, plans, audits, trends, latestScan,
    map: {
      score: overallMapScore(latestRuns),
      avgRank: avg(latestRuns.flatMap((r) => (r.avgRank != null ? [r.avgRank] : []))),
      top3: latestRuns.reduce((a, r) => a + r.top3, 0), measured: latestRuns.reduce((a, r) => a + r.measured, 0),
      before: compared.length ? overallMapScore(compared.map((x) => x.first!)) : null,
      now: compared.length ? overallMapScore(compared.map((x) => x.latest)) : null,
      since: compared.length ? compared.map((x) => x.first!.at).sort((a, b) => a.getTime() - b.getTime())[0] : null,
    },
  };
}

export type LoadedBusiness = NonNullable<Awaited<ReturnType<typeof loadBusiness>>>;
