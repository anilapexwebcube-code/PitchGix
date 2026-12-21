// POST /api/gmb/search-places: suggests businesses while a name is typed, finds a business by name,
// or confirms the one behind a Place ID or CID.
// Used by the review link and review reply tools, with or without an account (see tool-allowance.ts).
import "server-only";
import { z } from "zod";
import { findSingleListing, ListingLookupError, lookupListing, placesKey } from "@/lib/gmb/listing-lookup";
import { findListings, MapsLimitError, PlacesNarrowError } from "@/lib/gmb/places";
import { PlacesSearchError, searchPlacesByText, type TextSearchPlace } from "@/lib/gmb/places-api";
import { isBusinessPlaceId } from "@/lib/gmb/review-link";
import { jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

const MAX_BODY_BYTES = 2_048;

// Checked in this order, so a body with several fields is read as a search.
const SearchBody = z.union([
  z.object({ query: z.string().max(500) }),
  z.object({ suggest: z.string().max(200) }),
  z.object({ placeId: z.string().max(300) }),
  z.object({ cid: z.string().max(40) }),
]);

const NO_CLEAR_MATCH = "Google couldn’t narrow that down to one business. Add the street or city, or paste the business’s Google Maps link.";
const AREA_ONLY = "That Maps link shows an area of the map, not a business. Click the business on Google Maps first, then copy the link.";

/** Text Search lists several matches but needs a key. Without one, Google Maps can still find a clear match. */
async function searchBusinesses(query: string): Promise<TextSearchPlace[]> {
  const hasKey = query.trim().length < 2 || Boolean(await placesKey());
  let apiError: unknown = null;
  if (hasKey) {
    try {
      return await searchPlacesByText(query);
    } catch (error) {
      if (error instanceof PlacesSearchError && error.status < 500) throw error;
      apiError = error;
    }
  }

  const isArea = /^business near -?\d/.test(query);
  const listing = isArea ? null : await findSingleListing(query.trim().slice(0, 200)).catch((error) => {
    throw apiError ?? error;
  });
  if (listing) return [{ placeId: listing.placeId, name: listing.name, address: listing.address }];
  throw apiError ?? new PlacesSearchError(isArea ? AREA_ONLY : NO_CLEAR_MATCH, 404);
}

export type Suggestion = {
  placeId: string;
  name: string;
  address: string;
  category: string;
  rating: number | null;
  reviews: number | null;
  photo: string;
};

type Suggestions = { places: Suggestion[]; hint?: string };

const SUGGEST_TTL_MS = 10 * 60_000;
const SUGGEST_CACHE_SIZE = 300;
// Per server instance. People type the same names again and again; an answer from the cache costs Google nothing.
const suggestCache = new Map<string, { at: number; value: Suggestions }>();

const suggestKey = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

function cachedSuggestions(key: string) {
  const hit = suggestCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > SUGGEST_TTL_MS) {
    suggestCache.delete(key);
    return null;
  }
  return hit.value;
}

function keepSuggestions(key: string, value: Suggestions) {
  suggestCache.delete(key);
  suggestCache.set(key, { at: Date.now(), value });
  while (suggestCache.size > SUGGEST_CACHE_SIZE) suggestCache.delete(suggestCache.keys().next().value as string);
}

/** Up to 6 listings from the public Google Maps search (no key), like the audit and grid scan pickers. */
async function suggestBusinesses(key: string, spend: () => Promise<unknown>): Promise<Suggestions> {
  if (key.length < 3) return { places: [] };
  const cached = cachedSuggestions(key);
  if (cached) return cached;
  await spend();
  let value: Suggestions;
  try {
    const listings = await findListings(key);
    value = {
      places: listings.filter((p) => isBusinessPlaceId(p.placeId)).slice(0, 6).map((p) => ({
        placeId: p.placeId,
        name: p.name,
        address: p.address,
        category: p.category,
        rating: p.rating,
        reviews: p.reviews,
        photo: p.photo?.startsWith("https://") ? p.photo : "",
      })),
    };
  } catch (error) {
    if (!(error instanceof PlacesNarrowError)) throw error;
    value = { places: [], hint: error.message };
  }
  keepSuggestions(key, value);
  return value;
}

export type SpendKind = "search" | "suggest";

/** `spend` takes one use of the caller's allowance (or throws); it runs only for a well-formed request. */
export async function handleSearchPlaces(request: Request, spend: (kind: SpendKind) => Promise<unknown>): Promise<Response> {
  try {
    const parsed = SearchBody.safeParse(await readJson(request, MAX_BODY_BYTES));
    if (!parsed.success) throw new ToolRequestError("Provide a business name or address in the query field.", 400);
    const search = parsed.data;
    if ("suggest" in search) {
      try {
        return jsonOk(await suggestBusinesses(suggestKey(search.suggest), () => spend("suggest")));
      } catch (error) {
        if (error instanceof ToolRequestError) throw error;
        if (!(error instanceof MapsLimitError)) console.error("[gmb/search-places] suggestions", error);
        return jsonError("Suggestions aren’t available right now. Press the search button instead.", 503);
      }
    }
    await spend("search");
    if (!("query" in search)) return jsonOk({ listing: await lookupListing(search) });
    return jsonOk({ places: await searchBusinesses(search.query) });
  } catch (error) {
    if (error instanceof ToolRequestError) return jsonError(error.message, error.status);
    if (error instanceof ListingLookupError) return jsonError(error.message, error.status, { code: error.code });
    if (error instanceof PlacesSearchError) return jsonError(error.message, error.status);
    console.error("[gmb/search-places]", error);
    return jsonError("Google Places search failed unexpectedly. Please try again.", 502);
  }
}
