import assert from "node:assert/strict";
import { test } from "node:test";
import { ReplyRequest } from "./review-reply-ai";
import { readJson, ToolRequestError } from "./tool-request";

const request = (body: string, headers: Record<string, string> = {}) => new Request("https://pitchgix.test/api/gmb/review-response", {
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body,
});

const status = async (req: Request, max = 1_024) => {
  try {
    await readJson(req, max);
    return 200;
  } catch (error) {
    assert.ok(error instanceof ToolRequestError);
    return error.status;
  }
};

test("both API routes accept only small same-origin JSON bodies", async () => {
  assert.equal(await status(request(JSON.stringify({ placeId: "x" }))), 200);
  assert.equal(await status(request(JSON.stringify({ placeId: "x" }), { origin: "https://pitchgix.test" })), 200);
  assert.equal(await status(request("{}", { origin: "https://attacker.example" })), 403);
  assert.equal(await status(request("{}", { "content-type": "text/plain" })), 415);
  assert.equal(await status(request(JSON.stringify({ placeId: "x".repeat(2_000) }))), 413);
  assert.equal(await status(request("{not json")), 400);
});

test("a reply request needs review words or stars, a known tone, and sane lengths", () => {
  const valid = { review: { text: "  Great service\r\nThanks  ", rating: 5 }, tone: "friendly" };
  const parsed = ReplyRequest.safeParse(valid);
  assert.ok(parsed.success);
  assert.equal(parsed.data.review.text, "Great service\nThanks");
  assert.deepEqual(parsed.data.business, { name: "", category: "", details: "" });
  assert.ok(ReplyRequest.safeParse({ review: { rating: 1 }, tone: "short" }).success, "stars alone are enough");

  for (const body of [
    { ...valid, review: { text: "", rating: null } },
    { ...valid, review: { text: "   " } },
    { ...valid, tone: "sarcastic" },
    { ...valid, review: { text: "Great", rating: 6 } },
    { ...valid, review: { text: "x".repeat(5_001), rating: 1 } },
    { ...valid, business: { details: "x".repeat(601) } },
  ]) {
    assert.equal(ReplyRequest.safeParse(body).success, false, JSON.stringify(body).slice(0, 80));
  }
});
