import { findSingleListing, ListingLookupError, lookupListing, placesKey } from "@/lib/gmb/listing-lookup";
import { PlacesSearchError, searchPlacesByText, type TextSearchPlace } from "@/lib/gmb/places-api";

const MAX_BODY_BYTES = 2_048;

type SearchRequest = { query: string } | { placeId: string } | { cid: string };

async function readSearch(request: Request): Promise<SearchRequest> {
  const reader = request.body?.getReader();
  if (!reader) throw new PlacesSearchError("Provide a business name or address to search.", 400);

  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new PlacesSearchError("The business search is too long.", 413);
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new PlacesSearchError("The request body must be valid JSON.", 400);
  }
  if (typeof body === "object" && body !== null) {
    if ("query" in body && typeof body.query === "string") return { query: body.query };
    if ("placeId" in body && typeof body.placeId === "string") return { placeId: body.placeId };
    if ("cid" in body && typeof body.cid === "string") return { cid: body.cid };
  }
  throw new PlacesSearchError("Provide a business name or address in the query field.", 400);
}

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

function isCrossOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}

export async function POST(request: Request) {
  if (isCrossOrigin(request)) {
    return Response.json({ message: "Cross-origin business searches aren’t allowed." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ message: "Send the business search as JSON." }, { status: 415 });
  }

  try {
    const search = await readSearch(request);
    if (!("query" in search)) {
      return Response.json({ listing: await lookupListing(search) }, { headers: { "Cache-Control": "no-store" } });
    }
    const places = await searchBusinesses(search.query);
    return Response.json({ places }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ListingLookupError) {
      return Response.json({ message: error.message, code: error.code }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    }
    const status = error instanceof PlacesSearchError ? error.status : 502;
    const message = error instanceof PlacesSearchError
      ? error.message
      : "Google Places search failed unexpectedly. Please try again.";
    return Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
