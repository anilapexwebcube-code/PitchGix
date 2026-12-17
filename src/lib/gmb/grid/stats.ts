// Numbers, comparisons and advice from a finished grid scan. Pure, client-safe.
import { pointValue } from "../visibility";
import { areaKm2, distanceM, middleOf, toMetres } from "./geo";
import { OK, type GridBusiness, type GridConfig, type KeywordData, type LatLng, type Priority, type ScanBiz } from "./types";

/** A rank outside Google's 20 results counts as 21 in every average. */
const ABSENT = 21;
const r1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export type Band = "excellent" | "good" | "medium" | "low" | "poor" | "none";
export const BANDS: { key: Band; label: string; range: string; fill: string; text: string }[] = [
  { key: "excellent", label: "Excellent", range: "1-3", fill: "#10b981", text: "#022c22" },
  { key: "good", label: "Good", range: "4-5", fill: "#a3e635", text: "#1a2e05" },
  { key: "medium", label: "Medium", range: "6-10", fill: "#facc15", text: "#422006" },
  { key: "low", label: "Low", range: "11-15", fill: "#fb923c", text: "#431407" },
  { key: "poor", label: "Poor", range: "16-20", fill: "#e11d48", text: "#fff" },
  { key: "none", label: "Not in top 20", range: "20+", fill: "#475569", text: "#fff" },
];
export const bandOf = (rank: number | null): Band =>
  rank == null || rank > 20 ? "none" : rank <= 3 ? "excellent" : rank <= 5 ? "good" : rank <= 10 ? "medium" : rank <= 15 ? "low" : "poor";
export const bandColor = (rank: number | null) => BANDS.find((b) => b.key === bandOf(rank))!;
export const rankText = (rank: number | null) => (rank == null || rank > 20 ? "20+" : String(rank));
/** Word and colour for an average rank. */
export function grade(avg: number | null): { label: string; band: Band } {
  if (avg == null) return { label: "Not measured", band: "none" };
  if (avg > 20.5) return { label: "Not ranking", band: "none" };
  if (avg <= 3) return { label: "Excellent", band: "excellent" };
  if (avg <= 7) return { label: "Strong", band: "good" };
  if (avg <= 11) return { label: "Medium", band: "medium" };
  return avg <= 15 ? { label: "Low", band: "low" } : { label: "Weak", band: "poor" };
}

/** The business's own place in a list of results, matched by Google's IDs (by name only when it has none). */
export function findMe(biz: Pick<ScanBiz, "placeId" | "cid" | "name">[], me: Pick<GridBusiness, "placeId" | "cid" | "name">): number {
  const i = biz.findIndex((b) => (me.placeId && b.placeId === me.placeId) || (me.cid && b.cid === me.cid));
  if (i >= 0 || me.placeId || me.cid) return i;
  const n = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return biz.findIndex((b) => n(b.name) === n(me.name));
}

/** Rank of one business at every point: a number, null = not in the top 20, undefined = not measured. */
export const ranksOf = (d: KeywordData, biz: number): (number | null | undefined)[] =>
  d.points.map((p) => { if (p.s !== OK) return undefined; const i = p.list.indexOf(biz); return i < 0 ? null : i + 1; });
export const myRanks = (d: KeywordData): (number | null | undefined)[] => d.points.map((p) => (p.s === OK ? p.rank : undefined));

export type RankStats = {
  measured: number; pins: number;
  /** average over every measured point, not shown = 21 */
  avg: number | null;
  /** 0–100: points weighted by rank (#1 = full, #20 = almost nothing) */
  voice: number; top3: number; top3Pct: number; visiblePct: number;
  best: number | null; worst: number | null;
  /** points at #4–#7 */
  quickWins: number;
  bands: Record<Band, number>;
};

export function rankStats(all: (number | null | undefined)[]): RankStats {
  const m = all.filter((r): r is number | null => r !== undefined);
  const found = m.filter((r): r is number => r != null && r <= 20);
  const n = m.length || 1;
  const bands: Record<Band, number> = { excellent: 0, good: 0, medium: 0, low: 0, poor: 0, none: 0 };
  for (const r of m) bands[bandOf(r)]++;
  const top3 = bands.excellent;
  return {
    measured: m.length, pins: found.length,
    avg: m.length ? r1(m.reduce<number>((s, r) => s + (r ?? ABSENT), 0) / n) : null,
    voice: r1((m.reduce<number>((s, r) => s + pointValue(r), 0) / n) * 100),
    top3, top3Pct: Math.round((top3 / n) * 100), visiblePct: r1((found.length / n) * 100),
    best: found.length ? Math.min(...found) : null, worst: found.length ? Math.max(...found) : null,
    quickWins: found.filter((r) => r >= 4 && r <= 7).length, bands,
  };
}

export type Rival = ScanBiz & RankStats & { /** index in KeywordData.biz; -1 = the business itself when it shows nowhere */ i: number; you: boolean };

/** Everyone Google showed on the grid, best average rank first; the business itself is always in it. */
export function rivals(d: KeywordData, me: GridBusiness): Rival[] {
  const mine = findMe(d.biz, me);
  const rows: Rival[] = d.biz.map((b, i) => ({ ...b, ...rankStats(i === mine ? myRanks(d) : ranksOf(d, i)), i, you: i === mine }));
  if (mine < 0) rows.push({ name: me.name, placeId: me.placeId, cid: me.cid, address: me.address, category: me.category, rating: me.rating, reviews: me.reviews, lat: me.lat, lng: me.lng, photo: me.photo, ...rankStats(myRanks(d)), i: -1, you: true });
  return rows.sort((a, b) => (a.avg ?? 99) - (b.avg ?? 99) || b.pins - a.pins || (b.reviews ?? 0) - (a.reviews ?? 0));
}

export const mapsLink = (b: { placeId: string; cid: string; name: string; address: string }) =>
  b.cid ? `https://www.google.com/maps?cid=${b.cid}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name} ${b.address}`.trim())}${b.placeId ? `&query_place_id=${encodeURIComponent(b.placeId)}` : ""}`;

const SECTORS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export type Zone = { name: string; avg: number; points: number };
export type Ring = { name: string; avg: number; points: number };

const centreOf = (g: GridConfig): LatLng => (g.shape === "draw" && g.polygon.length ? middleOf(g.polygon) : g);

/** Average rank by compass direction and by distance from the centre. */
export function zones(g: GridConfig, ranks: (number | null | undefined)[]): { sectors: Zone[]; rings: Ring[] } {
  const c = centreOf(g);
  const far = Math.max(1, ...g.points.map((p) => distanceM(c, p)));
  const sector: number[][] = SECTORS.map(() => []), ring: number[][] = [[], [], []];
  g.points.forEach((p, i) => {
    const r = ranks[i];
    if (r === undefined) return;
    const v = r ?? ABSENT, part = distanceM(c, p) / far, d = toMetres(c, p);
    ring[part < 0.34 ? 0 : part < 0.67 ? 1 : 2].push(v);
    if (part >= 0.2) sector[Math.round((((Math.atan2(d.east, d.north) * 180) / Math.PI + 360) % 360) / 45) % 8].push(v);
  });
  return {
    sectors: SECTORS.map((name, i) => ({ name, avg: r1(mean(sector[i]) ?? 0), points: sector[i].length })).filter((z) => z.points),
    rings: ["Centre", "Middle", "Outer edge"].map((name, i) => ({ name, avg: r1(mean(ring[i]) ?? 0), points: ring[i].length })).filter((z) => z.points),
  };
}

export type Action = { title: string; priority: Priority; topic: string; text: string };
export type Insights = {
  stats: RankStats; rivals: Rival[]; others: Rival[];
  areaKm2: number; avgRating: number | null; avgReviews: number | null;
  position: string; leader: Rival | null; dominators: number; categories: Category[];
  weakest: Zone | null; rings: Ring[]; actions: Action[];
};

export type Category = { name: string; n: number; avg: number | null; rating: number | null; top: Rival[] };

/** The other businesses by their main Google category: how many, how well they rank and the three best. `others` is best first. */
function byCategory(others: Rival[]): Category[] {
  const groups = new Map<string, Rival[]>();
  for (const r of others) { const c = r.category || "No category"; groups.set(c, [...(groups.get(c) ?? []), r]); }
  const part = (xs: (number | null)[], digits: number) => { const m = mean(xs.filter((x): x is number => x != null)); return m == null ? null : Math.round(m * digits) / digits; };
  return [...groups].map(([name, rows]) => ({ name, n: rows.length, avg: part(rows.map((r) => r.avg), 10), rating: part(rows.map((r) => r.rating), 100), top: rows.slice(0, 3) }))
    .sort((a, b) => b.n - a.n || (a.avg ?? 99) - (b.avg ?? 99));
}

const s = (n: number, word = "point") => `${n} ${word}${n === 1 ? "" : "s"}`;

export function insights(g: GridConfig, d: KeywordData): Insights {
  const all = rivals(d, g.business), others = all.filter((r) => !r.you), me = all.find((r) => r.you)!;
  const st = rankStats(myRanks(d)), n = st.measured;
  const z = zones(g, myRanks(d));
  const rated = others.filter((r) => r.rating != null);
  const avgRating = mean(rated.map((r) => r.rating!)), avgReviews = mean(others.map((r) => r.reviews ?? 0));
  const byTop3 = [...others].sort((a, b) => b.top3 - a.top3 || (a.avg ?? 99) - (b.avg ?? 99));
  const leader = byTop3[0]?.top3 ? byTop3[0] : null;
  const ordered = [...z.sectors].sort((a, b) => b.avg - a.avg);
  // only a real difference between directions is worth acting on
  const weakest = st.pins && ordered.length > 1 && ordered[0].avg - ordered.at(-1)!.avg >= 1 ? ordered[0] : null;
  const myReviews = g.business.reviews ?? me.reviews ?? 0, myRating = g.business.rating ?? me.rating;
  const strong = others.filter((r) => r.top3).slice(0, 5);
  const strongReviews = mean(strong.map((r) => r.reviews ?? 0));

  const actions: Action[] = [];
  if (n && st.bands.none / n >= 0.5) {
    actions.push({ title: "Get found across the area", priority: "high", topic: "Foundation",
      text: `${g.business.name} is not in the top 20 at ${st.bands.none} of ${s(n)}. Check that the main category and services match this search, list the business with the same name, address and phone in the main directories, and earn links from local websites.` });
  }
  if (weakest) {
    actions.push({ title: `Work on the ${weakest.name}`, priority: weakest.avg > 10 ? "high" : "medium", topic: "Area",
      text: `The average rank there is ${weakest.avg} over ${s(weakest.points)}, the weakest side of the grid. Write a page for that neighbourhood, get reviews that name it, and ask for links from businesses located there.` });
  }
  if (strongReviews != null && strongReviews > myReviews * 1.3 && strongReviews - myReviews >= 5) {
    actions.push({ title: "Close the review gap", priority: "high", topic: "Reviews",
      text: `The businesses in the top 3 have ${Math.round(strongReviews)} reviews on average; you have ${myReviews}. Ask every recent customer for a review and answer each one.` });
  }
  if (myRating != null && avgRating != null && avgRating - myRating >= 0.3) {
    actions.push({ title: "Raise the rating", priority: "medium", topic: "Reviews",
      text: `Your rating is ${myRating}; the others average ${r1(avgRating)}. Answer the 1 and 2 star reviews first and fix what they mention.` });
  }
  if (st.quickWins) {
    actions.push({ title: "Push the near misses into the top 3", priority: "medium", topic: "Quick wins",
      text: `${s(st.quickWins)} ${st.quickWins === 1 ? "is" : "are"} at #4 to #7. A few new reviews and local links are usually enough to move these first.` });
  }
  const inner = z.rings[0], outer = z.rings.at(-1);
  if (inner && outer && inner !== outer && outer.avg - inner.avg >= 5 && st.pins) {
    actions.push({ title: "Reach further out", priority: "medium", topic: "Distance",
      text: `The rank drops from ${inner.avg} near the centre to ${outer.avg} at the edge. Service-area pages and local links from the outer neighbourhoods help most there.` });
  }
  if (!actions.length) {
    actions.push({ title: "Keep the lead", priority: "low", topic: "Upkeep", text: "You rank well on this grid. Keep new reviews, photos and posts coming, and scan again every month to see a change early." });
  }
  const weight = { high: 0, medium: 1, low: 2 };
  actions.sort((a, b) => weight[a.priority] - weight[b.priority]);

  return {
    stats: st, rivals: all, others, areaKm2: areaKm2(g), avgRating: avgRating == null ? null : r1(avgRating), avgReviews: avgReviews == null ? null : Math.round(avgReviews),
    position: !st.pins ? "Not visible yet" : all[0]?.you ? "Leading" : st.voice >= 50 ? "Strong" : st.voice >= 20 ? "Growing" : "Building",
    leader, dominators: others.filter((r) => r.top3Pct > 50).length,
    categories: byCategory(others),
    weakest, rings: z.rings, actions,
  };
}

/** For each point of `now`, the rank an earlier scan had at the same place (undefined = it had no point there). */
export function ranksBefore(now: GridConfig, then: GridConfig, d: KeywordData): (number | null | undefined)[] {
  const near = Math.min(now.spacingM, then.spacingM) * 0.35, old = myRanks(d);
  return now.points.map((p) => {
    let best = -1, gap = near;
    then.points.forEach((q, i) => { const m = distanceM(p, q); if (m <= gap) { gap = m; best = i; } });
    return best < 0 ? undefined : old[best];
  });
}
/** Places gained (+) or lost (−) at a point; not in the top 20 counts as 21. */
export const change = (now: number | null | undefined, before: number | null | undefined) =>
  now === undefined || before === undefined ? null : (before ?? ABSENT) - (now ?? ABSENT);
