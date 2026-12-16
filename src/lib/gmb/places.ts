// Find a business's Google listing by name, from the Google Maps search results (no API key).
// The response format is Google's own and undocumented: every field is read defensively, and a
// field that is missing simply stays empty for the teammate to fill.
import "server-only";

export type PlaceDetails = {
  placeId: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  website: string;
  mapsUrl: string;
  category: string;
  additionalCategories: number | null;
  rating: number | null;
  reviews: number | null;
  hoursSet: boolean;
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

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

function toPlace(info: unknown): PlaceDetails | null {
  const name = text(at(info, 11));
  if (!name) return null;
  const placeId = text(at(info, 78));
  const cidHex = text(at(info, 10)).split(":")[1] || "";
  let mapsUrl = "";
  if (/^0x[0-9a-f]+$/i.test(cidHex)) mapsUrl = `https://maps.google.com/?cid=${BigInt(cidHex).toString()}`;
  else if (placeId) mapsUrl = `https://www.google.com/maps/place/?q=place_id:${placeId}`;
  const categories = at(info, 13);
  const cats = Array.isArray(categories) ? categories.filter((c): c is string => typeof c === "string") : [];
  const website = text(at(info, 7, 0));
  return {
    placeId,
    name,
    address: text(at(info, 39)) || text(at(info, 18)),
    city: text(at(info, 183, 1, 3)),
    phone: text(at(info, 178, 0, 0)),
    website: /^https?:\/\//i.test(website) ? website : "",
    mapsUrl,
    category: cats[0] || "",
    additionalCategories: cats.length ? cats.length - 1 : null,
    rating: num(at(info, 4, 7)),
    reviews: num(at(info, 4, 8)),
    hoursSet: Array.isArray(at(info, 203)),
  };
}

/** Listings on Google Maps for the search (best match first, at most 8). */
export async function searchPlaces(input: string): Promise<PlaceDetails[]> {
  const q = input.trim().replace(/\s+/g, " ").slice(0, 200);
  if (q.length < 2) return [];
  const url = `https://www.google.com/search?tbm=map&hl=en&gl=in&q=${encodeURIComponent(q)}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-IN,en;q=0.9" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch {
    throw new Error("Google Maps did not answer. Try again, or fill the fields by hand.");
  }
  if (res.status === 429) throw new Error("Google Maps is limiting searches from this server right now. Try again in a few minutes, or fill the fields by hand.");
  if (!res.ok) throw new Error(`Google Maps search failed (HTTP ${res.status}). Fill the fields by hand.`);
  const raw = await res.text();
  const start = raw.indexOf("\n");
  let data: unknown;
  try { data = JSON.parse(raw.slice(start + 1).replace(/\/\*""\*\/\s*$/, "")); }
  catch { throw new Error("Google Maps answered in a form this tool cannot read. Fill the fields by hand."); }
  const rows = at(data, 0, 1);
  if (!Array.isArray(rows)) return [];
  // Several branches match: Google then sends only map pins, not the listings themselves.
  const pins = at(data, 16, 0, 0, 7, 11, 2);
  const noDetails = !rows.some((r) => Array.isArray(at(r, 14)));
  if (noDetails && Array.isArray(pins) && pins.length) {
    throw new Error(`Google Maps found ${pins.length} places for this name. Add the area or street, e.g. "${q} Malviya Nagar", to get the exact listing.`);
  }
  const seen = new Set<string>();
  const out: PlaceDetails[] = [];
  for (const row of rows) {
    const p = toPlace(at(row, 14));
    if (!p) continue;
    const key = p.placeId || `${p.name}|${p.address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= 8) break;
  }
  return out;
}

/** The listing with this place ID, found again by searching its name and address. */
export async function placeDetails(placeId: string, name: string, address: string): Promise<PlaceDetails> {
  const found = await searchPlaces(`${name} ${address}`.trim());
  const match = found.find((p) => p.placeId === placeId) ?? (placeId ? undefined : found[0]);
  if (!match) throw new Error("Google Maps did not return this listing for its name and address. Check the client's name and address, or fill the fields by hand.");
  return match;
}
