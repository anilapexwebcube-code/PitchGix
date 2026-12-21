// POST /api/gmb/search-places: finds a business by name, or confirms the one behind a Place ID or CID.
// Used by the review link and review reply tools, with or without an account (see tool-allowance.ts).
import "server-only";
import { z } from "zod";
import { findSingleListing, ListingLookupError, lookupListing, placesKey } from "@/lib/gmb/listing-lookup";
import { PlacesSearchError, searchPlacesByText, type TextSearchPlace } from "@/lib/gmb/places-api";
import { jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

const MAX_BODY_BYTES = 2_048;

// Checked in this order, so a body with several fields is read as a search.
const SearchBody = z.union([
  z.object({ query: z.string().max(500) }),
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

/** `spend` takes one use of the caller's allowance (or throws); it runs only for a well-formed request. */
export async function handleSearchPlaces(request: Request, spend: () => Promise<unknown>): Promise<Response> {
  try {
    const parsed = SearchBody.safeParse(await readJson(request, MAX_BODY_BYTES));
    if (!parsed.success) throw new ToolRequestError("Provide a business name or address in the query field.", 400);
    const search = parsed.data;
    await spend();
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
