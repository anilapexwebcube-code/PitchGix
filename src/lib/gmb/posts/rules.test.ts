import assert from "node:assert/strict";
import { test } from "node:test";
import { busiestDays, checkPost, cleanTopics, fairShares, gridDays, momentOf, monthSpan, nextTopic, planDays, planText, topicsFromRows, webLink } from "./rules";
import { fromGooglePosts } from "./google";
import type { Topic } from "./types";

const topic = (text: string, share = 0): Topic => ({ text, share, url: "" });

test("a post: contact details stop it, style only warns", () => {
  assert.equal(checkPost("Our team now repairs tablets as well. Drop in any weekday.").ok, true);
  for (const bad of ["Call us on +91 98765 43210 for a quote.", "Write to hello@example.com for a quote.", "Follow us at instagram.com/ourshop today.", "Follow @our_shop for more photos."]) assert.equal(checkPost(bad).ok, false, bad);
  assert.equal(checkPost("Write to hello@example.com for a quote.").blocking.length, 1, "an address is not also a handle");
  const web = checkPost("Read more on example.com about our work.");
  assert.deepEqual([web.ok, web.warnings.length], [true, 1]);
  assert.deepEqual([checkPost("Get 20% off all services this month.", "City Dental").ok, checkPost("Get 20% off all rooms this month.", "Hotel Sunrise").ok], [true, false]);
  assert.equal(checkPost("BIG NEWS FROM OUR SHOP: WE ARE OPEN ON SUNDAYS NOW").warnings.length, 1);
  assert.equal(checkPost("We are open on Sundays now!!!!").warnings.length, 1);
  assert.deepEqual(checkPost("We open at 10 a.m. and serve 1000000 cups a year.").warnings, []);
});

test("links", () => {
  assert.equal(webLink("example.com/book"), "https://example.com/book");
  assert.deepEqual([webLink("javascript:alert(1)"), webLink("two words.com"), webLink("https://u:p@example.com"), webLink("")], [null, null, null, null]);
});

test("the days of a plan", () => {
  const now = new Date("2026-12-23T20:00:00Z"); // already Thursday 24 Dec in India
  const p = { days: [2, 5], monthly: false, hour: 10, timezone: "Asia/Kolkata" };
  const days = planDays(p, now);
  assert.deepEqual([days[0], days[1], days.length], ["2026-12-25", "2026-12-29", 8]);
  assert.deepEqual(planDays({ ...p, days: [2], monthly: true }, now), ["2027-01-05", "2027-02-02"]);
  assert.deepEqual(planDays({ ...p, days: [] }, now), []);
  assert.equal(planText(p), "Tue, Fri at 10:00 am");
  assert.equal(planText({ ...p, days: [2], monthly: true, hour: 0 }), "The first Tuesday of each month at 12:00 am");
  assert.equal(planText({ ...p, days: [1, 2, 3, 4, 5, 6, 7], hour: 15 }), "Every day at 3:00 pm");
});

test("a time where the business is", () => {
  assert.equal(momentOf("2026-12-25", "10:00", "Asia/Kolkata")!.toISOString(), "2026-12-25T04:30:00.000Z");
  assert.equal(momentOf("2026-02-30", "10:00", "Asia/Kolkata"), null);
  assert.equal(monthSpan("2026-12", "Asia/Kolkata")[0].toISOString(), "2026-11-30T18:30:00.000Z");
  const g = gridDays("2026-12");
  assert.deepEqual([g[0], g.at(-1), g.length], ["2026-11-29", "2027-01-02", 35]);
  assert.deepEqual([gridDays("2026-02")[0], gridDays("2026-02").length], ["2026-02-01", 28]);
});

test("shares add up to 100", () => {
  assert.deepEqual(fairShares([topic("a"), topic("b"), topic("c")]).map((x) => x.share), [34, 33, 33]);
  assert.deepEqual(fairShares([topic("a", 50), topic("b", 150)]).map((x) => x.share), [25, 75]);
  assert.deepEqual(fairShares([]), []);
});

test("topics take turns by their share", () => {
  const list = [topic("a", 50), topic("b", 25), topic("c", 25)], used: string[] = [];
  for (let i = 0; i < 8; i++) used.push(nextTopic(list, used)!.text);
  assert.deepEqual(["a", "b", "c"].map((x) => used.filter((u) => u === x).length), [4, 2, 2]);
  assert.equal(nextTopic([], used), null);
  assert.equal(nextTopic([topic("a", 0), topic("b", 100)], ["b", "b"])!.text, "b", "a share of 0 is never used");
});

test("topics from a file", () => {
  const got = topicsFromRows([["Topic", "Link"], ["Tooth whitening", "example.com/white"], ["  "], ["tooth  Whitening"], ["Braces", "not a link"]]);
  assert.deepEqual(got, [{ text: "Tooth whitening", share: 0, url: "https://example.com/white" }, { text: "Braces", share: 0, url: "" }]);
  assert.equal(cleanTopics(Array.from({ length: 150 }, (_, i) => ({ text: `Topic ${i}` }))).length, 100);
});

test("busiest weekdays", () => {
  assert.deepEqual(busiestDays([{ date: "2026-12-21", n: 5 }, { date: "2026-12-22", n: 9 }, { date: "2026-12-28", n: 6 }], 3), [{ day: 1, n: 11 }, { day: 2, n: 9 }]);
});

test("Google's posts: live first, then newest; types, buttons and only web links", () => {
  const got = fromGooglePosts([
    { name: "a", state: "REJECTED", summary: "no", createTime: "2026-03-01T00:00:00Z" },
    { name: "b", state: "LIVE", topicType: "OFFER", summary: "old", createTime: "2026-01-01T00:00:00Z", offer: { couponCode: "X1" }, callToAction: { actionType: "LEARN_MORE", url: "javascript:alert(1)" } },
    { name: "c", state: "LIVE", summary: "new", createTime: "2026-02-01T00:00:00Z", media: [{ mediaFormat: "PHOTO", googleUrl: "https://lh3.example/1" }] },
    { name: "d", state: "SCHEDULED", summary: "later", createTime: "2026-02-01T00:00:00Z", scheduledTime: "2026-04-01T00:00:00Z" },
  ]);
  assert.deepEqual(got.map((p) => p.name), ["c", "b", "d", "a"]);
  assert.deepEqual([got[1].type, got[1].coupon, got[1].button, got[1].buttonUrl], ["Offer", "X1", "Learn more", ""]);
  assert.deepEqual([got[0].photo, got[2].at], ["https://lh3.example/1", "2026-04-01T00:00:00Z"]);
});
