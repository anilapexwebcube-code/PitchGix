import { placesKey } from "@/lib/gmb/listing-lookup";
import { fetchPlaceReviews, PlaceReviewsError } from "@/lib/gmb/place-reviews";
import { spendAllowance } from "@/lib/gmb/tool-allowance";
import { isCrossOrigin, jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

// Each fetch is a billed Places call (Enterprise + Atmosphere), so visitors get a small allowance.
const MEMBER_LIMIT = { max: 60, windowMin: 15, lockMin: 15 };
const VISITOR_LIMIT = { max: 10, windowMin: 15, lockMin: 15 };

/** Tells the page whether reviews can be fetched at all, so it can lead with pasting when they can't. */
export async function GET(request: Request) {
  if (isCrossOrigin(request)) return jsonError("Cross-origin requests aren’t allowed.", 403);
  return jsonOk({ available: Boolean(await placesKey()) });
}

export async function POST(request: Request) {
  try {
    const body = await readJson(request, 1_024);
    const placeId = typeof body === "object" && body !== null && "placeId" in body && typeof body.placeId === "string" ? body.placeId.trim() : "";
    if (!placeId) throw new ToolRequestError("Choose a business first.", 400);
    await spendAllowance({
      tool: "gmb_review_reply",
      name: "review-fetch",
      member: MEMBER_LIMIT,
      visitor: VISITOR_LIMIT,
      memberMessage: "You’ve fetched reviews 60 times in 15 minutes. Wait a few minutes, or paste the review text instead.",
      visitorMessage: "This free tool fetches reviews up to 10 times every 15 minutes from your network. Paste the review text instead, or try again later.",
    });
    return jsonOk(await fetchPlaceReviews(placeId));
  } catch (error) {
    if (error instanceof ToolRequestError) return jsonError(error.message, error.status);
    if (error instanceof PlaceReviewsError) return jsonError(error.message, error.status, { code: error.code });
    console.error("[gmb/place-reviews]", error);
    return jsonError("Something went wrong on the server. Paste the review text instead, or try again.", 500);
  }
}
