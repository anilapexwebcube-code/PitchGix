import { aiEnabled } from "@/lib/ai";
import { generateReviewReply, ReplyRequest } from "@/lib/gmb/review-reply-ai";
import { spendAllowance } from "@/lib/gmb/tool-allowance";
import { isCrossOrigin, jsonError, jsonOk, readJson, ToolRequestError } from "@/lib/gmb/tool-request";

export const maxDuration = 60;

const MEMBER_LIMIT = { max: 120, windowMin: 15, lockMin: 15 };
const VISITOR_LIMIT = { max: 10, windowMin: 15, lockMin: 15 };

const INVALID = "Paste the review (or choose its star rating), pick a tone, and keep the review under 5,000 characters.";

export async function GET(request: Request) {
  if (isCrossOrigin(request)) return jsonError("Cross-origin requests aren’t allowed.", 403);
  return jsonOk({ available: await aiEnabled().catch(() => false) });
}

export async function POST(request: Request) {
  try {
    const parsed = ReplyRequest.safeParse(await readJson(request, 24_000));
    if (!parsed.success) throw new ToolRequestError(INVALID, 400);
    if (!(await aiEnabled())) {
      throw new ToolRequestError("The AI reply writer isn’t switched on for this site yet. An admin can add an OpenAI API key in Settings → AI replies.", 503);
    }
    const userId = await spendAllowance({
      tool: "gmb_review_reply",
      name: "review-reply",
      member: MEMBER_LIMIT,
      visitor: VISITOR_LIMIT,
      memberMessage: "You’ve written 120 replies in 15 minutes. Wait a few minutes and try again.",
      visitorMessage: "This free tool writes up to 10 replies every 15 minutes from your network. Please try again later.",
    });
    const body = parsed.data;
    const result = await generateReviewReply({
      review: body.review,
      business: body.business,
      tone: body.tone,
      signOff: body.signOff,
      previousReply: body.previousReply,
      userId,
    });
    return jsonOk(result);
  } catch (error) {
    if (error instanceof ToolRequestError) return jsonError(error.message, error.status);
    const message = error instanceof Error ? error.message : "";
    // askStructured's errors are written for people; database errors are not.
    if (message && !/failed query|relation|column|syntax|ECONNREFUSED/i.test(message)) return jsonError(message, 502);
    console.error("[gmb/review-response]", error);
    return jsonError("Something went wrong on the server. Please try again.", 500);
  }
}
