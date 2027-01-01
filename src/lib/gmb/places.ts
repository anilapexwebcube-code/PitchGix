// Google Maps listings without an API key: the Maps search results, read the way the Maps page
// reads them. The response format is Google's own and undocumented: every field is read
// defensively, and a field that is missing simply stays empty (the report then says "not read").
import "server-only";

/** One day of opening hours as Google shows it; minutes = time open that day (null = not understood). */
export type DayHours = { day: string; text: string; minutes: number | null };
/** A profile attribute (Accessibility, Amenities…): on = the business says it has it. */
export type PlaceAttribute = { group: string; label: string; on: boolean };

export type PlaceDetails = {
  placeId: string;
  /** decimal customer ID (the number in maps.google.com/?cid=…) */
  cid: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  website: string;
  mapsUrl: string;
  category: string;
  /** every category, the main one first */
  categories: string[];
  additionalCategories: number | null;
  rating: number | null;
  reviews: number | null;
  hoursSet: boolean;
  /** Monday first; empty when the listing has no hours */
  hours: DayHours[];
  /** hours open in a week, when every day was understood */
  hoursPerWeek: number | null;
  description: string;
  attributes: PlaceAttribute[];
  /** "Identifies as women-owned", "LGBTQ+ friendly"… */
  highlights: string[];
  lat: number | null;
  lng: number | null;
  /** two-letter country of the listing (missing on audits made before the grid scan existed) */
  country?: string;
  /** profile picture on Google; "" when the business has none (missing on older data) */
  photo?: string;
  /** Google offers "Claim this business": no verified owner (read for the suspension check) */
  claimable?: boolean;
  /** Google marks the business closed */
  closed?: "" | "permanently" | "temporarily";
  /** a notice about fake or paused reviews shown on the listing, if any */
  reviewNotice?: string;
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** Google answered 429: too many searches from this server for now. */
export class MapsLimitError extends Error {}

/** Safe nested read: at(x, 4, 7) is x[4][7], or undefined when any step is missing. */
function at(x: unknown, ...path: number[]): unknown {
  let cur = x;
  for (const i of path) {
    if (!Array.isArray(cur)) return undefined;
    cur = cur[i];
  }
  return cur;
}
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Minutes open in one day from Google's intervals ([text, [[open h, m], [close h, m]]] each). */
function dayMinutes(intervals: unknown[]): number | null {
  let total = 0;
  for (const iv of intervals) {
    const label = text(at(iv, 0));
    if (/open 24 hours/i.test(label)) return 1440;
    if (/^closed$/i.test(label)) continue;
    const open = at(iv, 1, 0), close = at(iv, 1, 1);
    if (!Array.isArray(open) || !Array.isArray(close) || typeof open[0] !== "number" || typeof close[0] !== "number") return null;
    const o = open[0] * 60 + (num(open[1]) ?? 0);
    let c = close[0] * 60 + (num(close[1]) ?? 0);
    if (c <= o) c += 1440; // past midnight
    total += c - o;
  }
  return Math.min(total, 1440);
}

function readHours(info: unknown): DayHours[] {
  const rows = list(at(info, 203, 0));
  const out: DayHours[] = [];
  for (const r of rows) {
    const day = text(at(r, 0));
    if (!DAYS.includes(day)) continue;
    const intervals = list(at(r, 3));
    out.push({ day, text: intervals.map((iv) => text(at(iv, 0))).filter(Boolean).join(", ").replace(/ /g, " "), minutes: dayMinutes(intervals) });
  }
  return out.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day));
}

function readAttributes(info: unknown): PlaceAttribute[] {
  const out: PlaceAttribute[] = [];
  for (const g of list(at(info, 100, 1))) {
    const group = text(at(g, 1));
    for (const it of list(at(g, 2))) {
      const label = text(at(it, 1));
      const v = at(it, 2, 1, 0, 0);
      if (label && (v === 0 || v === 1)) out.push({ group, label, on: v === 1 });
    }
  }
  return out;
}

/** The profile picture, asked for at 120 px instead of the 44 px Google puts in the results. */
function readPhoto(info: unknown): string {
  const url = text(at(info, 157));
  return /^https:\/\/[a-z0-9]+\.googleusercontent\.com\/[^\s"'<>]+$/.test(url) ? url.replace(/([/=])s\d+(?=-)/, "$1s120").slice(0, 500) : "";
}

/** Every string anywhere in the listing (bounded), for notices whose position Google doesn't fix. */
function allStrings(x: unknown, out: string[] = [], depth = 0): string[] {
  if (out.length > 4000 || depth > 12) return out;
  if (typeof x === "string") out.push(x);
  else if (Array.isArray(x)) for (const v of x) allStrings(v, out, depth + 1);
  return out;
}

const REVIEW_NOTICE = /(fake|suspicious|unusual) (reviews?|activity|engagement)|reviews? (are|have been|were) (paused|turned off|restricted|removed|limited)|(not|isn.t|aren.t) (accepting|taking) (new )?reviews|new reviews (are )?(paused|turned off)/i;

function readStatus(info: unknown): Pick<PlaceDetails, "claimable" | "closed" | "reviewNotice"> {
  const strings = allStrings(info);
  const closed = strings.find((t) => /^(permanently|temporarily) closed$/i.test(t.trim()));
  const notice = strings.find((t) => t.length < 400 && REVIEW_NOTICE.test(t)) ?? "";
  return {
    claimable: text(at(info, 49, 1)) === "Claim this business" || /business\.google\.com\/create/.test(text(at(info, 49, 0))),
    closed: closed ? (/^perm/i.test(closed.trim()) ? "permanently" : "temporarily") : "",
    reviewNotice: notice.trim().slice(0, 300),
  };
}

function toPlace(info: unknown): PlaceDetails | null {
  const name = text(at(info, 11));
  if (!name) return null;
  const placeId = text(at(info, 78));
  const cidHex = text(at(info, 10)).split(":")[1] || "";
  let cid = "";
  try { if (/^0x[0-9a-f]+$/i.test(cidHex)) cid = BigInt(cidHex).toString(); } catch { /* keep empty */ }
  const mapsUrl = cid ? `https://maps.google.com/?cid=${cid}` : placeId ? `https://www.google.com/maps/place/?q=place_id:${placeId}` : "";
  const cats = list(at(info, 13)).filter((c): c is string => typeof c === "string");
  const website = text(at(info, 7, 0));
  const hours = readHours(info);
  const week = hours.length === 7 && hours.every((h) => h.minutes != null) ? Math.round(hours.reduce((s, h) => s + h.minutes!, 0) / 60) : null;
  const highlights = [...new Set(list(at(info, 196, 1)).map((h) => text(at(h, 1, 0))).filter(Boolean))];
  return {
    placeId,
    cid,
    name,
    address: text(at(info, 39)) || text(at(info, 18)),
    city: text(at(info, 183, 1, 3)),
    phone: text(at(info, 178, 0, 0)),
    website: /^https?:\/\//i.test(website) ? website : "",
    mapsUrl,
    category: cats[0] || "",
    categories: cats,
    additionalCategories: cats.length ? cats.length - 1 : null,
    rating: num(at(info, 4, 7)),
    reviews: num(at(info, 4, 8)),
    hoursSet: Array.isArray(at(info, 203)),
    hours,
    hoursPerWeek: week,
    description: text(at(info, 154, 0, 0)).slice(0, 1000),
    attributes: readAttributes(info),
    highlights,
    lat: num(at(info, 9, 2)),
    lng: num(at(info, 9, 3)),
    country: text(at(info, 243)),
    photo: readPhoto(info),
    ...readStatus(info),
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One Google Maps search. `near` centres the map on a point, as a phone standing there would. */
async function mapsSearch(q: string, near?: { lat: number; lng: number; span: number }, country = "in"): Promise<unknown> {
  let url = `https://www.google.com/search?tbm=map&hl=en&gl=${/^[a-z]{2}$/i.test(country) ? country.toLowerCase() : "in"}&q=${encodeURIComponent(q)}`;
  if (near) url += `&pb=!4m8!1m3!1d${Math.round(near.span)}!2d${near.lng.toFixed(7)}!3d${near.lat.toFixed(7)}!3m2!1i1024!2i768!4f13.1!7i20!10b1`;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-IN,en;q=0.9" }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
    } catch {
      if (attempt < 1) { await sleep(1500); continue; }
      throw new Error("Google Maps did not answer. Try again.");
    }
    if (res.status === 429) {
      if (attempt < 1) { await sleep(2500); continue; }
      throw new MapsLimitError("Google Maps is limiting searches from this server right now. Try again in a few minutes.");
    }
    if (!res.ok) throw new Error(`Google Maps search failed (HTTP ${res.status}).`);
    const raw = await res.text();
    try { return JSON.parse(raw.slice(raw.indexOf("\n") + 1).replace(/\/\*""\*\/\s*$/, "")); }
    catch { throw new Error("Google Maps answered in a form this tool cannot read."); }
  }
}

function rowsOf(data: unknown): PlaceDetails[] {
  const seen = new Set<string>();
  const out: PlaceDetails[] = [];
  for (const row of list(at(data, 0, 1))) {
    const p = toPlace(at(row, 14));
    if (!p) continue;
    const key = p.placeId || p.cid || `${p.name}|${p.address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Google Maps found several branches with this name and needs the area to pick one. */
export class PlacesNarrowError extends Error {}

/** Listings on Google Maps for the search (best match first, at most 8), with Google's own errors. */
export async function findListings(input: string): Promise<PlaceDetails[]> {
  const q = input.trim().replace(/\s+/g, " ").slice(0, 200);
  if (q.length < 2) return [];
  const data = await mapsSearch(q);
  const rows = at(data, 0, 1);
  if (!Array.isArray(rows)) return [];
  // Several branches match: Google then sends only map pins, not the listings themselves.
  const pins = at(data, 16, 0, 0, 7, 11, 2);
  const noDetails = !rows.some((r) => Array.isArray(at(r, 14)));
  if (noDetails && Array.isArray(pins) && pins.length) {
    throw new PlacesNarrowError(`Google Maps found ${pins.length} places for this name. Add the area or street, e.g. "${q} Malviya Nagar", to get the exact listing.`);
  }
  return rowsOf(data).slice(0, 8);
}

/**
 * Like findListings, but when several branches have the name it lists them (at most 8) instead of asking for the area.
 * Google sends the listings themselves as soon as the map has a place to stand; seen from this far it still picks by the words.
 */
export async function findBranches(input: string): Promise<PlaceDetails[]> {
  try { return await findListings(input); }
  catch (e) {
    if (!(e instanceof PlacesNarrowError)) throw e;
    const rows = await rankedNear(input.trim().replace(/\s+/g, " "), 22, 79, 3_000_000);
    if (!rows.length) throw e;
    return rows.slice(0, 8);
  }
}

/** Listings on Google Maps for the search, for the client form (its errors say the fields can be filled by hand). */
export async function searchPlaces(input: string): Promise<PlaceDetails[]> {
  try { return await findListings(input); }
  catch (e) {
    if (e instanceof PlacesNarrowError) throw e;
    throw new Error(`${(e as Error).message} Or fill the fields by hand.`);
  }
}

/** The listing with this place ID, found again by searching its name and address. */
export async function placeDetails(placeId: string, name: string, address: string): Promise<PlaceDetails> {
  const found = await searchPlaces(`${name} ${address}`.trim());
  const match = found.find((p) => p.placeId === placeId) ?? (placeId ? undefined : found[0]);
  if (!match) throw new Error("Google Maps did not return this listing for its name and address. Check the client's name and address, or fill the fields by hand.");
  return match;
}

/**
 * The Google Maps results for a search term as seen from one point (up to 20, in Google's order).
 * span = metres the map shows across; it changes the order a little, so audits always use the same one.
 * country = whose Google is asked: the same search is ordered differently in India and in the US.
 */
export async function rankedNear(keyword: string, lat: number, lng: number, span: number, country?: string): Promise<PlaceDetails[]> {
  const data = await mapsSearch(keyword.trim().slice(0, 120), { lat, lng, span }, country || undefined);
  return rowsOf(data).slice(0, 20);
}

const normName = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

/** Position (1-based) of the business in a result list, or null when it is not there. */
export function positionOf(list: PlaceDetails[], me: { placeId: string; cid: string; name: string }): number | null {
  let i = list.findIndex((p) => (me.placeId && p.placeId === me.placeId) || (me.cid && p.cid === me.cid));
  if (i < 0 && !me.placeId && !me.cid && me.name) i = list.findIndex((p) => normName(p.name) === normName(me.name));
  return i < 0 ? null : i + 1;
}
