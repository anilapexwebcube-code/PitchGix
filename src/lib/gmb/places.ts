// Google Places API (New): find a business by name and read its listing details.
// Uses the Google API key saved in Settings (the same key as PageSpeed).
import "server-only";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";

export type PlaceSuggestion = { placeId: string; name: string; detail: string };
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
