// Google Places API (New): find a business by name and read its listing details.
// Uses the Google API key saved in Settings (the same key as PageSpeed).
import "server-only";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";
import { isGooglePlaceId } from "@/lib/gmb/review-link";

export type PlaceSuggestion = { placeId: string; name: string; detail: string };
export type TextSearchPlace = { placeId: string; name: string; address: string };

export class PlacesSearchError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PlacesSearchError";
  }
}

export type PlaceDetails = {
  placeId: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  website: string;
  mapsUrl: string;
  category: string;
  rating: number | null;
  reviews: number | null;
  hoursSet: boolean;
  status: string;
};

export async function googleKey(): Promise<string> {
  const enc = (await getSettings()).pagespeedKeyEnc;
  if (!enc) return "";
  try { return decrypt(enc); } catch { return ""; }
}

async function call(url: string, init: RequestInit): Promise<unknown> {
  const key = await googleKey();
  if (!key) throw new Error("Add the Google API key in Settings → Google API key first.");
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, ...(init.headers || {}) },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } };
  if (!res.ok) {
    const msg = body.error?.message || `HTTP ${res.status}`;
    if (body.error?.status === "PERMISSION_DENIED") throw new Error(`Google refused the key: ${msg} Enable "Places API (New)" for the key's project.`);
    throw new Error(`Google Places: ${msg}`);
  }
  return body;
}

const SESSION = /^[A-Za-z0-9_-]{8,64}$/;

export async function searchPlaces(input: string, session: string): Promise<PlaceSuggestion[]> {
  const q = input.trim().slice(0, 200);
  if (q.length < 2) return [];
  const body = (await call("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    body: JSON.stringify({ input: q, languageCode: "en", ...(SESSION.test(session) ? { sessionToken: session } : {}) }),
  })) as { suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[] };
  return (body.suggestions || []).flatMap((s) => {
    const p = s.placePrediction;
    if (!p?.placeId) return [];
    return [{ placeId: p.placeId, name: p.structuredFormat?.mainText?.text || p.text?.text || "", detail: p.structuredFormat?.secondaryText?.text || "" }];
  });
}

export async function searchPlacesByText(input: string): Promise<TextSearchPlace[]> {
  const textQuery = input.trim().replace(/\s+/g, " ").slice(0, 200);
  if (textQuery.length < 2) {
    throw new PlacesSearchError("Enter a business name and, if possible, its city or address.", 400);
  }

  const key = process.env.GOOGLE_MAPS_API_KEY?.trim() || await googleKey();
  if (!key) {
    throw new PlacesSearchError(
      "Business search needs a Google API key. Add one in Settings → Google API key, or configure GOOGLE_MAPS_API_KEY on the server.",
      503,
    );
  }

  let response: Response;
  try {
    response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress",
      },
      body: JSON.stringify({ textQuery, pageSize: 5 }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new PlacesSearchError("Google Places search timed out. Please try again.", 504);
    }
    throw new PlacesSearchError("The server couldn’t connect to Google Places. Please try again.", 502);
  }

  const payload = await response.json().catch(() => null) as {
    error?: { status?: string };
    places?: { id?: string; displayName?: { text?: string }; formattedAddress?: string }[];
  } | null;
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new PlacesSearchError(
        "Google Places API rejected the server key. Check that the key is valid and Places API (New) is enabled.",
        502,
      );
    }
    if (response.status === 429 || payload?.error?.status === "RESOURCE_EXHAUSTED") {
      throw new PlacesSearchError("Google Places search quota is temporarily unavailable. Please try again later.", 503);
    }
    if (response.status === 400) {
      throw new PlacesSearchError("Google Places couldn’t process this business search. Check the name or address and try again.", 422);
    }
    throw new PlacesSearchError("Google Places search failed. Please try again later.", 502);
  }

  if (!payload || !Array.isArray(payload.places)) {
    throw new PlacesSearchError("Google Places returned an unexpected response. Please try again.", 502);
  }
  return payload.places.flatMap((place) => {
    if (!place.id || !isGooglePlaceId(place.id)) return [];
    return [{
      placeId: place.id,
      name: place.displayName?.text?.trim() || "Unnamed business",
      address: place.formattedAddress?.trim() || "Address not available",
    }];
  });
}

const FIELDS = [
  "id", "displayName", "formattedAddress", "addressComponents", "nationalPhoneNumber", "internationalPhoneNumber",
  "websiteUri", "googleMapsUri", "primaryTypeDisplayName", "rating", "userRatingCount", "regularOpeningHours", "businessStatus",
].join(",");

export async function placeDetails(placeId: string, session = ""): Promise<PlaceDetails> {
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) throw new Error("Not a valid Google place.");
  const qs = SESSION.test(session) ? `?sessionToken=${session}` : "";
  const p = (await call(`https://places.googleapis.com/v1/places/${placeId}${qs}`, { method: "GET", headers: { "X-Goog-FieldMask": FIELDS } })) as {
    id: string; displayName?: { text: string }; formattedAddress?: string;
    addressComponents?: { longText: string; types: string[] }[];
    nationalPhoneNumber?: string; internationalPhoneNumber?: string; websiteUri?: string; googleMapsUri?: string;
    primaryTypeDisplayName?: { text: string }; rating?: number; userRatingCount?: number;
    regularOpeningHours?: unknown; businessStatus?: string;
  };
  const comp = (type: string) => p.addressComponents?.find((c) => c.types.includes(type))?.longText || "";
  return {
    placeId: p.id || placeId,
    name: p.displayName?.text || "",
    address: p.formattedAddress || "",
    city: comp("locality") || comp("administrative_area_level_3") || comp("administrative_area_level_2"),
    phone: p.nationalPhoneNumber || p.internationalPhoneNumber || "",
    website: p.websiteUri || "",
    mapsUrl: p.googleMapsUri || "",
    category: p.primaryTypeDisplayName?.text || "",
    rating: typeof p.rating === "number" ? p.rating : null,
    reviews: typeof p.userRatingCount === "number" ? p.userRatingCount : null,
    hoursSet: Boolean(p.regularOpeningHours),
    status: p.businessStatus || "",
  };
}
