// Numbers from the Google Maps results: where the business ranks, how much of the map it holds,
// and how it compares with the businesses Google shows for the same search. Pure, client-safe.
import type { GridData, GridPoint, MapResult, RankData } from "./types";

/** Points for one result: #1 = 1, #10 = 0.55, #20 = 0.05, not in the top 20 = 0. */
export const pointValue = (pos: number | null) => (pos != null && pos <= 20 ? (21 - pos) / 20 : 0);

export type GridStats = {
  measured: number;
  /** 0–100: the average of pointValue over the measured points */
  solv: number;
  /** average position where the business shows (top 20), null when it never shows */
  arp: number | null;
  /** average position over every point, not shown = 21 */
  atrp: number;
  top3: number;
  top10: number;
  top20: number;
  /** furthest distance from the address (km) at which it is still in the top 3; null = nowhere */
  top3ReachKm: number | null;
};

const R = 6371;
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function gridStats(g: GridData): GridStats {
  const pts = g.points.filter((p) => !p.failed);
  const n = pts.length || 1;
  const shown = pts.filter((p) => p.position != null && p.position <= 20);
  const top3 = pts.filter((p) => p.position != null && p.position <= 3);
  return {
    measured: pts.length,
    solv: Math.round((pts.reduce((s, p) => s + pointValue(p.position), 0) / n) * 1000) / 10,
    arp: shown.length ? Math.round((shown.reduce((s, p) => s + p.position!, 0) / shown.length) * 10) / 10 : null,
    atrp: Math.round((pts.reduce((s, p) => s + (p.position != null && p.position <= 20 ? p.position : 21), 0) / n) * 10) / 10,
    top3: top3.length,
    top10: pts.filter((p) => p.position != null && p.position <= 10).length,
    top20: shown.length,
    top3ReachKm: top3.length ? Math.round(Math.max(...top3.map((p) => distanceKm(g, p))) * 10) / 10 : null,
  };
}

/** The square of points around the centre, row by row from the north-west corner. */
export function gridPoints(lat: number, lng: number, size: number, spacingM: number): Omit<GridPoint, "position" | "top">[] {
  const half = (size - 1) / 2;
  const dLat = spacingM / 111_320;
  const dLng = spacingM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const out: Omit<GridPoint, "position" | "top">[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      out.push({ row, col, lat: lat + (half - row) * dLat, lng: lng + (col - half) * dLng });
    }
  }
  return out;
}

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};

export type Benchmark = {
  keyword: string;
  /** businesses compared (the others in the results, without the client) */
  count: number;
  you: MapResult | null;
  avgReviews: number | null; avgRating: number | null; avgCategories: number | null; avgHours: number | null;
  maxReviews: number | null;
  /** share of the others open 24 hours, 7 days */
  open247: number | null;
  leader: MapResult | null;
};

/** The client against the other businesses Google showed for a search term at the address. */
export function benchmark(k: RankData["keywords"][number], you: MapResult | null): Benchmark {
  const others = k.results.filter((r) => !r.you);
  const hours = others.filter((r) => r.hoursPerWeek != null);
  return {
    keyword: k.keyword,
    count: others.length,
    you: k.results.find((r) => r.you) ?? you,
    avgReviews: avg(others.map((r) => r.reviews)),
    avgRating: avg(others.map((r) => r.rating)),
    avgCategories: avg(others.map((r) => r.categories)),
    avgHours: avg(others.map((r) => r.hoursPerWeek)),
    maxReviews: others.length ? Math.max(...others.map((r) => r.reviews ?? 0)) : null,
    open247: hours.length ? Math.round((hours.filter((r) => r.hoursPerWeek === 168).length / hours.length) * 100) : null,
    leader: others[0] ?? null,
  };
}

/** Colour of a grid dot: green top 3, yellow 4–10, orange 11–20, red not in the top 20, grey not measured. */
export function rankColor(pos: number | null, failed?: boolean) {
  if (failed) return { fill: "#94a3b8", text: "#fff" };
  if (pos == null || pos > 20) return { fill: "#dc2626", text: "#fff" };
  if (pos <= 3) return { fill: "#059669", text: "#fff" };
  if (pos <= 10) return { fill: "#ca8a04", text: "#fff" };
  return { fill: "#ea580c", text: "#fff" };
}

/** Label on a grid dot. */
export const rankLabel = (pos: number | null, failed?: boolean) => (failed ? "?" : pos == null || pos > 20 ? "20+" : String(pos));

/** Dot radius in map pixels (on a 600 px map): smaller as the grid gets denser. */
export const dotRadius = (size: number) => Math.max(9, Math.min(21, Math.round(260 / (size + 1))));

/** The point nearest the grid centre (the business address). */
export function centreIndex(g: Pick<GridData, "lat" | "lng" | "points">): number {
  let best = 0, bestD = Infinity;
  g.points.forEach((p, i) => {
    const d = (p.lat - g.lat) ** 2 + (p.lng - g.lng) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
