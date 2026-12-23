import assert from "node:assert/strict";
import { test } from "node:test";
import { canBePost, dateFromAgo, fillTemplate, firstName, holdReason, monthBars, originalText, postProblems, quoteOf, replyProblems, serviceNamed, wasEdited } from "./rules";

test("a plain thank-you passes; offers for a changed review and leftovers are stopped", () => {
  assert.deepEqual(replyProblems("Thank you Asha! Glad the fitting went well.", "Asha Verma"), { blocking: [], warnings: [], ok: true });
  assert.equal(replyProblems("We will refund you if you update your review.").ok, false);
  assert.equal(replyProblems("Thanks {first_name}!").ok, false);
  assert.equal(replyProblems("").ok, false);
  assert.equal(replyProblems("न".repeat(1400)).ok, false, "Google counts bytes: 1,400 Hindi letters are over 4,096");
});

test("phone numbers, full names and legal talk are warnings; years and prices are not phone numbers", () => {
  assert.equal(replyProblems("Call us on +91 98290 12345 please.").warnings.length, 1);
  assert.equal(replyProblems("Thank you Asha Verma.", "Asha Verma").warnings.length, 1);
  assert.equal(replyProblems("Our lawyer will be in touch.").warnings.length, 1);
  assert.equal(replyProblems("Serving Jaipur since 1998, thank you.").warnings.length, 0);
});

test("a post may not carry a phone number", () => {
  assert.equal(postProblems("Lovely words from Asha. Call 0141 402 3344 today.").ok, false);
  assert.equal(postProblems("Lovely words from Asha about our website work.").ok, true);
});

test("templates fill in, and a bracketed part goes when its fill-in is empty", () => {
  const v = { first_name: "Asha", business_name: "Apex", service: "", city: "Jaipur" };
  assert.equal(fillTemplate("Thank you {first_name}! [Glad the {service} went well. ]See you in {city}.", v), "Thank you Asha! See you in Jaipur.");
  assert.equal(fillTemplate("Thank you {first_name}![ Glad the {service} went well.]", { ...v, service: "SEO", first_name: "" }), "Thank you! Glad the SEO went well.");
});

test("names, services and quotes come from the review only", () => {
  assert.equal(firstName("ASHA VERMA"), "Asha");
  assert.equal(firstName("A Google user"), "");
  assert.equal(firstName("x99_gamer"), "");
  assert.equal(serviceNamed("Their web design is great", ["seo", "Web Design"]), "Web Design");
  assert.equal(serviceNamed("Great museology talk", ["seo"]), "");
  assert.equal(quoteOf("Short and sweet."), "Short and sweet.");
  const long = quoteOf(`${"Really good work from start to finish. ".repeat(3)}${"word ".repeat(60)}`);
  assert.ok(long.length <= 170 && long.endsWith("."));
  assert.equal(canBePost({ stars: 5, comment: "Good" }), false);
});

test("Google's translation is dropped, the customer's words stay", () => {
  assert.equal(originalText("(Translated by Google) Very good\n\n(Original)\nबहुत बढ़िया"), "बहुत बढ़िया");
  assert.equal(originalText("बहुत बढ़िया\n\n(Translated by Google)\nVery good"), "बहुत बढ़िया");
});

test("an edit is new words or stars; a text cut short on Maps is not", () => {
  assert.equal(wasEdited({ stars: 5, comment: "Good" }, { stars: 2, comment: "Good" }, true), true);
  assert.equal(wasEdited({ stars: 5, comment: "Good work and fast" }, { stars: 5, comment: "Good work…" }, true), false);
  assert.equal(wasEdited({ stars: 5, comment: "Good work and fast" }, { stars: 5, comment: "Good work" }, false), true);
});

test("dates from 'ago' and the month bars", () => {
  const now = Date.UTC(2026, 11, 23);
  assert.equal(dateFromAgo("2 weeks ago", now)!.toISOString().slice(0, 10), "2026-12-09");
  assert.equal(dateFromAgo("yesterday", now), null);
  const bars = monthBars([{ month: "2026-12", n: 4 }, { month: "2026-07", n: 1 }], 6, new Date(now));
  assert.deepEqual(bars.map((b) => b.count), [1, 0, 0, 0, 0, 4]);
  assert.equal(bars[5].label, "Dec");
});

test("the autopilot posts only clean replies at or above the limit", () => {
  const o = { stars: 5, floor: 4, approveBelow: true, connected: true, riskFlags: [], reply: "Thank you Asha!", reviewer: "Asha Verma" };
  assert.equal(holdReason(o), "");
  assert.match(holdReason({ ...o, stars: 3 }), /4-star/);
  assert.equal(holdReason({ ...o, stars: 3, approveBelow: false }), "");
  assert.match(holdReason({ ...o, riskFlags: ["Legal action mentioned"] }), /yourself/);
  assert.match(holdReason({ ...o, reply: "Get a discount next time" }), /needs a look/);
  assert.match(holdReason({ ...o, connected: false }), /connected/);
});
