import { z } from "zod";
import { placesKey } from "@/lib/gmb/listing-lookup";
import { fetchPlaceReviews, PlaceReviewsError, placesKeyUsable } from "@/lib/gmb/place-reviews";
import { isGooglePlaceId } from "@/lib/gmb/review-link";
import { ALLOWANCES, spendAllowance } from "@/lib/gmb/tool-allowance";
import { isCrossOrigin, jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

const Body = z.object({ placeId: z.string().trim().min(1).max(300) });

/** Tells the page whether reviews can be fetched at all, so it can lead with pasting when they can't. */
export async function GET(request: Request) {
  if (isCrossOrigin(request)) return jsonError("Cross-origin requests aren’t allowed.", 403);
  return jsonOk({ available: placesKeyUsable() && Boolean(await placesKey()) });
}

export async function POST(request: Request) {
  try {
    const parsed = Body.safeParse(await readJson(request, 1_024));
    if (!parsed.success) throw new ToolRequestError("Choose a business first.", 400);
    if (!isGooglePlaceId(parsed.data.placeId)) {
      throw new ToolRequestError("That Place ID isn’t valid. Business Place IDs start with “ChIJ”.", 400);
    }
    if (!placesKeyUsable()) {
      throw new PlaceReviewsError("Fetching reviews from Google isn’t working on this site right now. Paste the review text instead.", 503, "key_rejected");
    }
    // No key: nothing to spend the allowance on (fetchPlaceReviews says so with code no_key).
    if (await placesKey()) await spendAllowance(ALLOWANCES.reviewFetch);
    return jsonOk(await fetchPlaceReviews(parsed.data.placeId));
  } catch (error) {
    if (error instanceof ToolRequestError) return jsonError(error.message, error.status);
    if (error instanceof PlaceReviewsError) return jsonError(error.message, error.status, { code: error.code });
    console.error("[gmb/place-reviews]", error);
    return jsonError("Something went wrong on the server. Paste the review text instead, or try again.", 500);
  }
}
