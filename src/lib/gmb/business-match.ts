// Which grid scans belong to which business, and the map half of the visibility score.
// Pure and client-safe: no database, no network.
//
// A business (a gmb_clients row) and a scan's business are the same listing when they share
// Google's Place ID or its CID (the number in maps.google.com/?cid=…). A Place ID that starts
// with "ChIJ" carries the CID inside it, so a listing saved with only one of the two still
// matches. The name is used only when neither side has any Google ID.

import { cidFromGoogleUrl, cidFromPlaceId } from "./review-link";

export type ListingIds = { placeId: string; cid: string; name: string };

/** Lower case, accents and punctuation removed: "Café  Roma!" and "cafe roma" are the same. */
export const plainName = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function cidOfUrl(mapsUrl: string): string {
  if (!mapsUrl) return "";
  try { return cidFromGoogleUrl(new URL(mapsUrl)) ?? ""; } catch { return ""; }
}

/** The Google IDs of a listing, filling the CID from the Place ID or the Maps link when it is missing. */
export function listingIds(x: { placeId?: string | null; cid?: string | null; mapsUrl?: string | null; name: string }): ListingIds {
  const placeId = (x.placeId ?? "").trim();
  const cid = (x.cid ?? "").trim() || (placeId && cidFromPlaceId(placeId)) || cidOfUrl(x.mapsUrl ?? "");
  return { placeId, cid, name: plainName(x.name) };
}

/** True when both describe the same Google listing. */
export function sameListing(a: ListingIds, b: ListingIds): boolean {
  if (a.placeId && b.placeId && a.placeId === b.placeId) return true;
  if (a.cid && b.cid) return a.cid === b.cid;
  if (a.placeId && b.placeId) return false;
  // one side has no Google ID at all: fall back to the name
  const noIds = (x: ListingIds) => !x.placeId && !x.cid;
  return (noIds(a) || noIds(b)) && !!a.name && a.name === b.name;
}

/** Finds the item for a listing quickly: by Place ID, then CID, then (only without IDs) by name. */
export function listingIndex<T extends { ids: ListingIds }>(items: T[]) {
  const byPlace = new Map<string, T>(), byCid = new Map<string, T>(), byName = new Map<string, T[]>();
  for (const it of items) {
    if (it.ids.placeId && !byPlace.has(it.ids.placeId)) byPlace.set(it.ids.placeId, it);
    if (it.ids.cid && !byCid.has(it.ids.cid)) byCid.set(it.ids.cid, it);
    if (it.ids.name) byName.set(it.ids.name, [...(byName.get(it.ids.name) ?? []), it]);
  }
  return (x: ListingIds): T | null =>
    (x.placeId && byPlace.get(x.placeId)) || (x.cid && byCid.get(x.cid)) ||
    (x.name ? (byName.get(x.name) ?? []).find((it) => sameListing(it.ids, x)) : undefined) || null;
}

/** A stable key for grouping listings that have not been added as a business yet. */
export const listingKey = (x: ListingIds) => (x.cid ? `cid:${x.cid}` : x.placeId ? `pid:${x.placeId}` : `name:${x.name}`);

// ---------- Map score ----------

/** Map half of the visibility score, 0–50: the share of searched points where the business is in the top 3. */
export const mapScore = (top3: number, measured: number) => (measured > 0 ? Math.round((top3 / measured) * 50) : null);

/** The parts of a grid that must match for two scans to be compared. */
export type GridShapeKey = { size: number; spacingM: number; shape: string; lat: number; lng: number; points: number };

const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

/**
 * Two scans of one keyword can be compared only when the grid is the same: same size, spacing and shape,
 * the same number of points, and a centre less than about 100 m apart.
 */
export function sameGrid(a: GridShapeKey, b: GridShapeKey): boolean {
  if (a.size !== b.size || a.shape !== b.shape || a.points !== b.points || !close(a.spacingM, b.spacingM, 1)) return false;
  const dLat = (a.lat - b.lat) * 111_320, dLng = (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng) <= 100;
}

export type KeywordRun = { scanId: string; at: Date; keyword: string; grid: GridShapeKey; top3: number; measured: number; avgRank: number | null };

/**
 * For each keyword: the latest finished run, and the first earlier run with the same grid, so the score is
 * compared like with like. Runs must be finished ones; any order.
 */
export function keywordTrends(runs: KeywordRun[]) {
  const byKeyword = new Map<string, KeywordRun[]>();
  for (const r of runs) {
    const k = r.keyword.trim().toLowerCase();
    byKeyword.set(k, [...(byKeyword.get(k) ?? []), r]);
  }
  return [...byKeyword.values()].map((list) => {
    const sorted = [...list].sort((a, b) => a.at.getTime() - b.at.getTime());
    const latest = sorted[sorted.length - 1];
    const first = sorted.find((r) => r !== latest && sameGrid(r.grid, latest.grid)) ?? null;
    return { keyword: latest.keyword, latest, first, history: sorted };
  }).sort((a, b) => b.latest.at.getTime() - a.latest.at.getTime());
}

/** The map score over the latest run of every keyword: their points added together. */
export function overallMapScore(latest: Pick<KeywordRun, "top3" | "measured">[]) {
  const top3 = latest.reduce((s, r) => s + r.top3, 0), measured = latest.reduce((s, r) => s + r.measured, 0);
  return mapScore(top3, measured);
}
