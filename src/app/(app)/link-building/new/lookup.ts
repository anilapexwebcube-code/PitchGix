// Business lookup for the campaign wizard: the GMB Review Link generator's own routes and link checks,
// then the listing's details turned into the fields of Step 1.
import { cidFromPlaceId, isBusinessPlaceId, parseReviewInput, ReviewLinkInputError } from "@/lib/gmb/review-link";
import { getListing } from "./actions";
import { toFields, weekHours, type Fields } from "@/lib/link-building/listing-fields";

export type Place = { placeId: string; name: string; address: string; category?: string };
/** Either one business, or several to choose from. */
export type Lookup = { place: Place } | { choices: Place[] };
/** What a listing fills in. Fields Google has no details for (email, products, social links…) are not part of it. */
export type Listing = { fields: Fields; note: string };

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isPlace = (v: unknown): v is Place => record(v) && typeof v.placeId === "string" && typeof v.name === "string" && typeof v.address === "string";

/** Is this a business name, rather than a link, a Place ID or embed code? */
export function isBusinessName(text: string): boolean {
  if (text.includes("\n") || text.trim().length > 120) return false;
  try { return parseReviewInput(text).kind === "search"; } catch { return false; }
}

async function post(path: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  let data: unknown, ok = false;
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    ok = res.ok;
    data = await res.json();
  } catch {
    throw new ReviewLinkInputError("Google Maps could not be reached. Try again, or fill the fields by hand.");
  }
  if (ok && record(data)) return data;
  throw new ReviewLinkInputError(record(data) && typeof data.message === "string" ? data.message : "Google Maps could not process this. Try again, or fill the fields by hand.");
}

/** Finds the business behind a name, a Google Maps link, a review link or a Place ID. Throws a ReviewLinkInputError to show. */
export async function findBusiness(input: string): Promise<Lookup> {
  const parsed = parseReviewInput(input);
  let placeId = parsed.kind === "listing" ? parsed.placeId : null;
  let cid = parsed.kind === "listing" ? parsed.cid : null;
  let query = parsed.kind === "search" ? parsed.query : null;
  if (parsed.kind === "resolve") {
    const data = await post("/api/gmb/resolve-maps-link", { url: parsed.url });
    if (typeof data.placeId === "string") placeId = data.placeId;
    else if (typeof data.cid === "string") cid = data.cid;
    else if (typeof data.searchQuery === "string") query = data.searchQuery;
  }
  if (placeId || cid) {
    const { listing } = await post("/api/gmb/search-places", placeId ? { placeId } : { cid: cid ?? "" });
    if (!isPlace(listing)) throw new ReviewLinkInputError("Google Maps returned an unexpected response. Try again.");
    return { place: listing };
  }
  if (!query) throw new ReviewLinkInputError("No business could be found from that link. Type the business name and city instead.");
  const { places } = await post("/api/gmb/search-places", { query });
  const choices = (Array.isArray(places) ? places : []).filter(isPlace).filter((p) => isBusinessPlaceId(p.placeId));
  if (!choices.length) throw new ReviewLinkInputError(`No business matched "${query}". Add the city or street and try again.`);
  return { choices };
}

/** Everything Google shows for the business; only its name, address and category when the full listing cannot be read. */
export async function loadListing(place: Place): Promise<Listing> {
  const r = await getListing(place.placeId, place.name, place.address).catch(() => ({ ok: false as const, error: "The full details could not be loaded." }));
  if (!r.ok) {
    const category = place.category ?? "";
    return {
      fields: toFields({
        cid: cidFromPlaceId(place.placeId) ?? "", name: place.name, address: place.address, category, categories: category ? [category] : [],
        city: "", phone: "", website: "", rating: null, reviews: null, hours: [], description: "", lat: null, lng: null,
      }),
      note: `${r.error} Only the name, address and category were filled in for ${place.name}.`,
    };
  }
  const p = r.place, split = p.hours.some((h) => h.text.includes(","));
  const missing = Object.entries({ phone: p.phone, website: p.website, city: p.city, "opening hours": weekHours(p.hours), description: p.description }).filter(([, v]) => !v).map(([k]) => k);
  return {
    fields: toFields(p),
    note: `Filled from Google Maps for ${p.name}.${missing.length ? ` Not found on the listing: ${missing.join(", ")}.` : ""}${split ? " Some days have a break, so check the opening hours." : ""}`,
  };
}
