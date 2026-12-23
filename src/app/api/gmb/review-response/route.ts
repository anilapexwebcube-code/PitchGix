import { recordRun } from "@/lib/activity";
import { aiEnabled } from "@/lib/ai";
import { generateReviewReply, ReplyRequest } from "@/lib/gmb/review-reply-ai";
import { ALLOWANCES, spendAllowance, type Spender } from "@/lib/gmb/tool-allowance";
import { errorFor, isCrossOrigin, jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

export const maxDuration = 60;

const INVALID = "Paste the review (or choose its star rating), pick a tone, and keep the review under 5,000 characters.";

/** Tells the page whether the AI is switched on, so it can say so before anyone types. */
export async function GET(request: Request) {
  if (isCrossOrigin(request)) return jsonError("Cross-origin requests aren’t allowed.", 403);
  return jsonOk({ available: await aiEnabled().catch(() => false) });
}

export async function POST(request: Request) {
  let spender: Spender | null = null;
  try {
    const parsed = ReplyRequest.safeParse(await readJson(request, 24_000));
    if (!parsed.success) throw new ToolRequestError(INVALID, 400);
    if (!(await aiEnabled())) {
      throw new ToolRequestError("The AI reply writer isn’t switched on for this site yet. An admin can add an OpenAI API key in Settings, under AI replies.", 503);
    }
    spender = await spendAllowance(ALLOWANCES.reviewReply);
    const body = parsed.data;
    const made = await generateReviewReply({
      review: body.review,
      business: body.business,
      tone: body.tone,
      signOff: body.signOff,
      previousReply: body.previousReply,
      userId: spender.userId,
    });
    // which business and how many stars, never the review or the reply
    await recordRun(spender, "tool.review_reply", { business: body.business.name, rating: body.review.rating });
    return jsonOk(made);
  } catch (error) {
    if (!(error instanceof ToolRequestError)) console.error("[gmb/review-response]", error);
    const { message, status } = errorFor(error, spender?.member ?? false, "The reply couldn’t be written right now. Please try again in a minute.");
    return jsonError(message, status);
  }
}
