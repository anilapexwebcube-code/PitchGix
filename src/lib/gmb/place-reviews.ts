// Reads a business's details and its public Google reviews with Places API (New) Place Details.
// Google returns at most five reviews per business, chosen by Google ("most relevant"), and there is
// no keyless or official way to read more: the full list is only available to the verified owner
// through the Business Profile API. Asking for the reviews field bills the call as
// "Place Details Enterprise + Atmosphere". Review text is shown, not stored, as Google's terms require.
import "server-only";
import { placesKey } from "@/lib/gmb/listing-lookup";
import { isGooglePlaceId } from "@/lib/gmb/review-link";
import type { FetchedReview, ReviewedPlace } from "@/lib/gmb/review-response";

export class PlaceReviewsError extends Error {
  constructor(message: string, readonly status: number, readonly code: "no_key" | "invalid_place_id" | "not_found" | "key_rejected" | "quota" | "unavailable") {
    super(message);
    this.name = "PlaceReviewsError";
  }
}

export const PLACE_REVIEWS_FIELDS = [
  "id", "displayName", "formattedAddress", "primaryTypeDisplayName", "rating", "userRatingCount",
  "googleMapsUri", "businessStatus", "reviews",
].join(",");

const STATUS: Record<string, ReviewedPlace["status"]> = {
  OPERATIONAL: "open",
  CLOSED_TEMPORARILY: "temporarily_closed",
  CLOSED_PERMANENTLY: "permanently_closed",
};

type ApiText = { text?: string; languageCode?: string };
type ApiReview = {
  name?: string;
  relativePublishTimeDescription?: string;
  rating?: number;
  text?: ApiText;
  originalText?: ApiText;
  authorAttribution?: { displayName?: string; uri?: string };
  publishTime?: string;
  googleMapsUri?: string;
};
type ApiPlace = {
  id?: string;
  displayName?: ApiText;
  formattedAddress?: string;
  primaryTypeDisplayName?: ApiText;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  businessStatus?: string;
  reviews?: ApiReview[];
};

/** Only Google's own https links are passed to the page. */
function googleLink(value: unknown) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)(google\.[a-z.]+|goo\.gl)$/i.test(url.hostname) ? url.toString() : "";
  } catch {
    return "";
  }
}

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");

export function toReview(review: ApiReview, index: number): FetchedReview {
  // originalText is what the customer wrote; text may be Google's translation of it.
  const text = review.originalText?.text ? review.originalText : review.text;
  const rating = typeof review.rating === "number" && review.rating >= 1 && review.rating <= 5 ? Math.round(review.rating) : null;
  return {
    id: clean(review.name, 300) || `review-${index}`,
    author: clean(review.authorAttribution?.displayName, 120) || "A Google user",
    authorUrl: googleLink(review.authorAttribution?.uri),
    rating,
    text: clean(text?.text, 5_000),
    language: clean(text?.languageCode, 20),
    relativeTime: clean(review.relativePublishTimeDescription, 60),
    publishTime: clean(review.publishTime, 40),
    googleMapsUrl: googleLink(review.googleMapsUri),
  };
}

const REJECTED_PAUSE_MS = 60 * 60_000;
// When Google refuses the key (Places API (New) off, no billing, wrong restrictions), asking again
// soon gets the same answer. Per server instance: the page then leads with the extension or pasting.
let keyRejectedAt = 0;

/** False for an hour after Google refused the key, so pages stop offering a fetch that can't work. */
export function placesKeyUsable() {
  return Date.now() - keyRejectedAt > REJECTED_PAUSE_MS;
}

export async function fetchPlaceReviews(placeId: string): Promise<{ place: ReviewedPlace; reviews: FetchedReview[] }> {
  if (!isGooglePlaceId(placeId)) {
    throw new PlaceReviewsError("That Place ID isn’t valid. Business Place IDs start with “ChIJ”.", 400, "invalid_place_id");
  }
  const key = await placesKey();
  if (!key) {
    throw new PlaceReviewsError(
      "Fetching reviews needs a Google Places API key, and none is set up. Paste the review text instead.",
      503,
      "no_key",
    );
  }

  let response: Response;
  try {
    response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": PLACE_REVIEWS_FIELDS },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new PlaceReviewsError("Google Places couldn’t be reached. Try again, or paste the review text instead.", 504, "unavailable");
  }

  const body = (await response.json().catch(() => null)) as (ApiPlace & { error?: { status?: string } }) | null;
  if (!response.ok) {
    const status = body?.error?.status;
    if (response.status === 404 || status === "NOT_FOUND") {
      throw new PlaceReviewsError("Google has no listing with that Place ID. The business may have closed, moved or been merged. Search for it by name instead.", 404, "not_found");
    }
    if (response.status === 400 || status === "INVALID_ARGUMENT") {
      throw new PlaceReviewsError("Google didn’t accept that Place ID. Search for the business by name instead.", 400, "invalid_place_id");
    }
    if (response.status === 429 || status === "RESOURCE_EXHAUSTED") {
      throw new PlaceReviewsError("The Google Places quota for fetching reviews is used up for now. Try later, or paste the review text instead.", 503, "quota");
    }
    if (response.status === 401 || response.status === 403 || status === "PERMISSION_DENIED") {
      keyRejectedAt = Date.now();
      console.warn("[gmb/place-reviews] Google refused the Places key:", body?.error?.status ?? response.status);
      throw new PlaceReviewsError("Google rejected the server’s API key for fetching reviews. Check that Places API (New) is enabled for it and billing is set up. You can still paste the review text.", 502, "key_rejected");
    }
    throw new PlaceReviewsError("Google Places couldn’t return the reviews right now. Try again, or paste the review text instead.", 502, "unavailable");
  }
  if (!body || typeof body !== "object") {
    throw new PlaceReviewsError("Google Places returned an unexpected answer. Try again, or paste the review text instead.", 502, "unavailable");
  }

  const place: ReviewedPlace = {
    placeId: body.id && isGooglePlaceId(body.id) ? body.id : placeId,
    name: clean(body.displayName?.text, 200),
    address: clean(body.formattedAddress, 300),
    category: clean(body.primaryTypeDisplayName?.text, 100),
    rating: typeof body.rating === "number" ? body.rating : null,
    reviewCount: typeof body.userRatingCount === "number" ? body.userRatingCount : null,
    mapsUrl: googleLink(body.googleMapsUri),
    status: STATUS[body.businessStatus ?? ""] ?? "unknown",
  };
  const reviews = (Array.isArray(body.reviews) ? body.reviews : []).slice(0, 5).map(toReview);
  return { place, reviews };
}
