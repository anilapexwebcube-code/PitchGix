// Confirms which business a Place ID or CID belongs to, and tests where a review link leads.
// Uses the Places API (New) when a key is configured. Without one it reads the public Google Maps
// embed, which needs no key but isn't a documented API: if Google changes it, lookups report
// "unavailable" and the generator still works without the confirmed name.
import "server-only";
import { googleKey } from "@/lib/gmb/places-api";
import {
  cidFromPlaceId,
  isBusinessPlaceId,
  isGoogleCid,
  isGoogleHost,
  isGPageUrl,
  parseFeatureId,
  placeIdFromGoogleUrl,
  type ReviewLinkErrorCode,
} from "@/lib/gmb/review-link";

export type BusinessListing = {
  placeId: string;
  cid: string | null;
  name: string;
  address: string;
  category: string;
  status: "open" | "temporarily_closed" | "permanently_closed" | "unknown";
  /** True when Google now lists this business under a different Place ID than the one supplied. */
  placeIdChanged: boolean;
};

export class ListingLookupError extends Error {
  constructor(message: string, readonly status: number, readonly code: ReviewLinkErrorCode) {
    super(message);
    this.name = "ListingLookupError";
  }
}

const notFound = () => new ListingLookupError(
  "Google has no public listing for this business. It may have closed, moved, been merged, or not been verified yet. Find it on Google Maps and paste its current link.",
  404,
  "not_found",
);
const notBusiness = (name: string) => new ListingLookupError(
  `${name ? `“${name}”` : "That link"} is a place or address on Google Maps, not a business listing, so a review link can’t be created for it. Paste the link of the business itself.`,
  422,
  "not_a_business",
);
const unavailable = () => new ListingLookupError(
  "Google Maps couldn’t be reached to confirm this business.",
  503,
  "unavailable",
);

const LOOKUP_TIMEOUT_MS = 10_000;

export async function placesKey() {
  // The settings lookup needs the database; lookups still work without a key if it's unreachable.
  return process.env.GOOGLE_MAPS_API_KEY?.trim() || await googleKey().catch(() => "");
}

type ApiPlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  businessStatus?: string;
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
};

const API_STATUS: Record<string, BusinessListing["status"]> = {
  OPERATIONAL: "open",
  CLOSED_TEMPORARILY: "temporarily_closed",
  CLOSED_PERMANENTLY: "permanently_closed",
};

/** Returns null when the API can't answer (no key, quota, outage) so the caller can try without it. */
async function lookupWithApi(placeId: string): Promise<BusinessListing | "missing" | null> {
  const key = await placesKey();
  if (!key) return null;
  try {
    const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: {
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "id,displayName,formattedAddress,businessStatus,primaryTypeDisplayName,types",
      },
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      cache: "no-store",
    });
    if (response.status === 404) return "missing";
    if (!response.ok) return null;
    const place = await response.json() as ApiPlace;
    const name = place.displayName?.text?.trim() ?? "";
    if (!place.id || !name) return null;
    const types = place.types ?? [];
    if (!types.includes("establishment") && !types.includes("point_of_interest")) throw notBusiness(name);
    return {
      placeId: place.id,
      cid: cidFromPlaceId(place.id),
      name,
      address: place.formattedAddress?.trim() ?? "",
      category: place.primaryTypeDisplayName?.text?.trim() ?? "",
      status: API_STATUS[place.businessStatus ?? ""] ?? "unknown",
      placeIdChanged: place.id !== placeId,
    };
  } catch (error) {
    if (error instanceof ListingLookupError) throw error;
    return null;
  }
}

/** Reads the JSON array passed to initEmbed(…), stopping at its matching bracket. */
function embedPayload(html: string): unknown[] | null {
  const marker = html.indexOf("initEmbed([");
  if (marker < 0) return null;
  const start = marker + "initEmbed(".length;
  let depth = 0;
  let inString = false;
  for (let index = start; index < html.length; index++) {
    const char = html[index];
    if (inString) {
      if (char === "\\") index++;
      else if (char === "\"") inString = false;
    } else if (char === "\"") inString = true;
    else if (char === "[") depth++;
    else if (char === "]" && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, index + 1)) as unknown[];
      } catch {
        return null;
      }
    }
  }
  return null;
}

const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

/** Returns null when Google shows no single listing. Throws "unavailable" if the page can't be read. */
async function lookupWithEmbed(params: Record<string, string>): Promise<Omit<BusinessListing, "placeIdChanged"> | null> {
  let html: string;
  try {
    const url = new URL("https://www.google.com/maps");
    for (const [key, value] of Object.entries({ ...params, output: "embed", hl: "en" })) url.searchParams.set(key, value);
    const response = await fetch(url, {
      headers: { accept: "text/html", "accept-language": "en" },
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) throw unavailable();
    html = await response.text();
  } catch {
    throw unavailable();
  }

  const payload = embedPayload(html);
  if (!payload) throw unavailable();
  const entry = list(list(payload[21])[3]);
  const ids = list(entry[0]);
  const feature = parseFeatureId(text(ids[0]));
  const name = text(entry[1]);
  if (!feature || !name) return null;
  // Google adds the CID only to listings with a profile; towns, streets and buildings don't have one.
  if (!isGoogleCid(text(ids[3])) || !feature.placeId) throw notBusiness(name);
  return {
    placeId: feature.placeId,
    cid: feature.cid,
    name,
    address: text(entry[13]) || list(entry[2]).map(text).filter(Boolean).join(", "),
    category: text(entry[12]),
    status: "unknown",
  };
}

export async function lookupListing(target: { placeId: string } | { cid: string }): Promise<BusinessListing> {
  const placeId = "placeId" in target ? target.placeId : null;
  if (placeId && !isBusinessPlaceId(placeId)) {
    throw new ListingLookupError("That isn’t a valid business Place ID.", 400, "invalid_place_id");
  }
  if ("cid" in target && !isGoogleCid(target.cid)) {
    throw new ListingLookupError("That isn’t a valid Google CID.", 400, "invalid_input");
  }

  const official = placeId ? await lookupWithApi(placeId) : null;
  if (official && official !== "missing") return official;

  const cid = "cid" in target ? target.cid : cidFromPlaceId(target.placeId);
  if (!cid) throw official === "missing" ? notFound() : unavailable();
  let listing: Awaited<ReturnType<typeof lookupWithEmbed>>;
  try {
    listing = await lookupWithEmbed({ cid });
  } catch (error) {
    if (official === "missing" && error instanceof ListingLookupError && error.code === "unavailable") throw notFound();
    throw error;
  }
  if (!listing) throw notFound();
  return { ...listing, placeIdChanged: placeId !== null && listing.placeId !== placeId };
}

/** Finds a business by name without an API key. Works only when Google is sure of one match. */
export async function findSingleListing(query: string) {
  try {
    return await lookupWithEmbed({ q: query });
  } catch (error) {
    if (error instanceof ListingLookupError && error.code === "not_a_business") return null;
    throw error;
  }
}

export type DestinationTest =
  | { result: "opens"; placeId: string | null; signInRequired: boolean }
  | { result: "broken" }
  | { result: "unavailable" };

const isReviewForm = (url: URL) => url.hostname.toLowerCase() === "search.google.com"
  && /^\/local\/writereview\/?$/i.test(url.pathname);

export function isTestableReviewUrl(url: URL) {
  return url.protocol === "https:" && !url.username && !url.password && !url.port && (isReviewForm(url) || isGPageUrl(url));
}

/**
 * Follows a review link the way a customer's browser does. Google asks for a sign-in before it shows
 * the form, even when the Place ID is wrong, so this proves where the link leads, not what's behind it.
 */
export async function testReviewDestination(reviewUrl: URL): Promise<DestinationTest> {
  let current = reviewUrl;
  let placeId: string | null = null;
  let reachedForm = false;
  const signal = AbortSignal.timeout(LOOKUP_TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= 5; hop++) {
      if (isReviewForm(current)) {
        reachedForm = true;
        placeId = placeIdFromGoogleUrl(current);
      }
      const response = await fetch(current, { redirect: "manual", cache: "no-store", headers: { accept: "text/html" }, signal });
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        const next = new URL(location, current);
        if (next.protocol !== "https:" || !isGoogleHost(next.hostname.toLowerCase())) return { result: "broken" };
        if (/^\/sorry(?:\/|$)/.test(next.pathname)) return { result: "unavailable" };
        if (next.hostname.toLowerCase() === "accounts.google.com") {
          return reachedForm ? { result: "opens", placeId, signInRequired: true } : { result: "broken" };
        }
        current = next;
        continue;
      }
      if (response.status === 429 || response.status >= 500) return { result: "unavailable" };
      return response.ok && reachedForm ? { result: "opens", placeId, signInRequired: false } : { result: "broken" };
    }
    return { result: "broken" };
  } catch {
    return { result: "unavailable" };
  }
}
