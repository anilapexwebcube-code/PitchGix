// Google Places API (New) Text Search, used by the review link and review reply tools.
// Needs a key: GOOGLE_MAPS_API_KEY on the server, or the Google API key saved in Settings.
// The keyless Maps search for the audit and the grid scan is in ./places.ts.
import "server-only";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";
import { isGooglePlaceId } from "@/lib/gmb/review-link";

export type TextSearchPlace = { placeId: string; name: string; address: string };

export class PlacesSearchError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PlacesSearchError";
  }
}

/** The Google API key saved in Settings (the same key as PageSpeed), or "". */
export async function googleKey(): Promise<string> {
  const enc = (await getSettings()).pagespeedKeyEnc;
  if (!enc) return "";
  try { return decrypt(enc); } catch { return ""; }
}

export async function searchPlacesByText(input: string): Promise<TextSearchPlace[]> {
  const textQuery = input.trim().replace(/\s+/g, " ").slice(0, 200);
  if (textQuery.length < 2) {
    throw new PlacesSearchError("Enter a business name and, if possible, its city or address.", 400);
  }

  const key = process.env.GOOGLE_MAPS_API_KEY?.trim() || await googleKey();
  if (!key) {
    throw new PlacesSearchError(
      "Business search needs a Google API key. Add one in Settings, under Google API key, or configure GOOGLE_MAPS_API_KEY on the server.",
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
