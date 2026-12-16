import "server-only";
// The audit's Google Maps steps: the client's listing, its rank at its own address for each
// search term, and the main search term from a square of points around the address.
import { MapsLimitError, placeDetails, positionOf, rankedNear, searchPlaces, type PlaceDetails } from "./places";
import { gridPoints } from "./visibility";
import type { GridData, GridPoint, MapResult, RankData } from "./types";

/** Metres the map shows across for every search: fixed, so audits compare with each other. */
export const MAP_SPAN = 3000;
export const GRID_SIZE = 5;
export const GRID_SPACING_M = 1000;

export type ClientRef = { name: string; placeId: string; address: string };
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

/** The client's listing as Google Maps shows it now. */
export async function readListing(c: ClientRef): Promise<PlaceDetails> {
  if (c.placeId) return placeDetails(c.placeId, c.name, c.address);
  const found = await searchPlaces(`${c.name} ${c.address}`.trim());
  const match = found.find((p) => norm(p.name) === norm(c.name)) ?? (found.length === 1 ? found[0] : undefined);
  if (!match) throw new Error("Google Maps did not return a listing with this exact name. Pick the business from the Google search on the client's page, then try again.");
  return match;
}

const toResult = (p: PlaceDetails, you: boolean): MapResult => ({
  name: p.name.slice(0, 160), placeId: p.placeId, cid: p.cid, rating: p.rating, reviews: p.reviews,
  category: p.category.slice(0, 80), categories: p.categories.length, hoursPerWeek: p.hoursPerWeek, you,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function rankAtAddress(me: PlaceDetails, keywords: string[]): Promise<RankData> {
  if (me.lat == null || me.lng == null) throw new Error("Google Maps did not give the listing's location.");
  const out: RankData = { lat: me.lat, lng: me.lng, span: MAP_SPAN, keywords: [] };
  for (const [i, keyword] of keywords.entries()) {
    if (i) await sleep(400);
    const list = await rankedNear(keyword, me.lat, me.lng, MAP_SPAN);
    const position = positionOf(list, me);
    out.keywords.push({ keyword, position, results: list.map((p, k) => toResult(p, position === k + 1)) });
  }
  return out;
}

/**
 * The main search term from GRID_SIZE × GRID_SIZE points, GRID_SPACING_M apart, centred on the address.
 * A few searches at a time; when Google starts limiting, the rest are marked failed (not "not found").
 */
export async function rankGrid(me: PlaceDetails, keyword: string, centre?: RankData["keywords"][number]): Promise<GridData> {
  if (me.lat == null || me.lng == null) throw new Error("Google Maps did not give the listing's location.");
  const base = gridPoints(me.lat, me.lng, GRID_SIZE, GRID_SPACING_M);
  const points: GridPoint[] = base.map((p) => ({ ...p, position: null, top: [] }));
  const mid = Math.floor((GRID_SIZE * GRID_SIZE) / 2);
  if (centre) {
    points[mid].position = centre.position;
    points[mid].top = centre.results.slice(0, 3).map((r) => r.name);
  }
  const todo = points.map((_, i) => i).filter((i) => !(centre && i === mid));
  let limited = false;
  const worker = async () => {
    while (todo.length) {
      const i = todo.shift()!;
      if (limited) { points[i].failed = true; continue; }
      try {
        const list = await rankedNear(keyword, points[i].lat, points[i].lng, MAP_SPAN);
        points[i].position = positionOf(list, me);
        points[i].top = list.slice(0, 3).map((p) => p.name.slice(0, 120));
      } catch (e) {
        points[i].failed = true;
        if (e instanceof MapsLimitError) limited = true;
      }
      await sleep(250);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const failed = points.filter((p) => p.failed).length;
  if (failed > 5) {
    throw new Error(limited
      ? `Google Maps limited the searches after ${points.length - failed} of ${points.length} points. Try again in a few minutes.`
      : `${failed} of ${points.length} map searches failed. Try again.`);
  }
  return { keyword, size: GRID_SIZE, spacingM: GRID_SPACING_M, span: MAP_SPAN, lat: me.lat, lng: me.lng, points };
}
