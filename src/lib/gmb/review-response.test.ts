import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReply, GOOGLE_REPLY_LIMIT, mergeRiskFlags, riskFlagsFromText } from "./review-response";

test("flags the reviews a manager should read first", () => {
  const review = "Waited three weeks for a callback. My elderly mother nearly fell over the step they left. I want compensation or I am going to trading standards.";
  assert.deepEqual(riskFlagsFromText(review).sort(), ["injury_or_safety", "money_demand", "regulator"].sort());
  assert.deepEqual(riskFlagsFromText("I'll be speaking to my lawyer about this."), ["legal_threat"]);
  assert.deepEqual(riskFlagsFromText("Got food poisoning after the chicken."), ["health_or_hygiene"]);
  assert.deepEqual(riskFlagsFromText("Call me on +44 7700 900123 to sort it."), ["personal_details"]);
});

test("does not flag ordinary praise or complaints", () => {
  for (const text of [
    "Came out same day for a blocked drain, sorted in under an hour and charged exactly what was quoted.",
    "Lovely food court and the tennis court was great. Fell in love with the place!",
    "The cleaning was thorough but they arrived an hour late.",
    "",
  ]) {
    assert.deepEqual(riskFlagsFromText(text), [], text);
  }
});

test("merges flags in a stable order and drops unknown ones", () => {
  assert.deepEqual(mergeRiskFlags(["legal_threat", "made_up"], ["injury_or_safety", "legal_threat"]), ["injury_or_safety", "legal_threat"]);
});

test("passes a normal reply with no checks", () => {
  assert.deepEqual(checkReply("Thank you, Priya. We're glad the drain was sorted quickly, and we'll pass your kind words to the team.", "Priya Sharma"), []);
});

test("warns when a reply offers money or goods in writing", () => {
  const [check] = checkReply("We're sorry. We'd like to offer you a full refund.");
  assert.equal(check.level, "warning");
  assert.match(check.message, /refund/);
  assert.equal(checkReply("We're sorry, but we don't offer refunds on custom orders.").length, 0);
});

test("warns about review gating, placeholders, private details and length", () => {
  assert.match(checkReply("Please update your review once we fix it.")[0].message, /change or remove/);
  assert.match(checkReply("Please call us on [phone number].")[0].message, /placeholder/);
  assert.equal(checkReply("Email us at help@example.com.")[0].level, "info");
  assert.match(checkReply("Thanks, Priya Sharma!", "Priya Sharma")[0].message, /full name/);
  assert.match(checkReply("x".repeat(GOOGLE_REPLY_LIMIT + 5))[0].message, /Shorten it by 5/);
  assert.equal(checkReply("   ")[0].message, "The reply is empty.");
});
