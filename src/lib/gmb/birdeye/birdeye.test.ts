import assert from "node:assert/strict";
import { test } from "node:test";
import { addUp, firstDay, rangeOf, windowed } from "./console-rules";
import { MAX_RULES, READY, cleanRule, cleanSaved, cleanSpec, matches, specText } from "./filters";
import { addDays, dayRows, falls, lastFilled, settle, statusFrom, statusFromError, type Day } from "./google-rules";
import type { BirdRow, FilterSpec, Rule } from "./types";

const row = (x: Partial<BirdRow> = {}): BirdRow => ({
  id: "1", name: "Shop", sub: "", photo: "", owner: null, ownerName: null, google: { status: "ok", since: null, checkedAt: null },
  now: { views: 70, calls: 4, website: 0, directions: 0 }, before: { views: 100, calls: 0, website: 10, directions: 0 },
  rating: 4.2, reviews: 10, unreplied: 2, map: { scanId: "s", avg: null, keyword: "", more: 0, at: "" }, audit: { score: 60, at: "" }, checked: true, todo: [], ...x,
});
const all = (...rules: Rule[]): FilterSpec => ({ match: "all", rules });

test("filters: only allowed parts are accepted", () => {
  assert.deepEqual(cleanRule({ measure: "views", op: "fell", value: " 030 " }), { measure: "views", op: "fell", value: "30" });
  for (const bad of [null, "x", { measure: "password", op: "is", value: "1" }, { measure: "views", op: "worse", value: "1" }, { measure: "views", op: "fell", value: "101" }, { measure: "rating", op: "below", value: "6" },
    { measure: "calls", op: "below", value: "-1" }, { measure: "calls", op: "below", value: "" }, { measure: "google", op: "is", value: "great" }]) assert.equal(cleanRule(bad), null, JSON.stringify(bad));
  const r = { measure: "todo", op: "atLeast", value: "1" };
  assert.equal(cleanSpec({ match: "all", rules: [] }), null);
  assert.equal(cleanSpec({ match: "all", rules: Array(MAX_RULES + 1).fill(r) }), null);
  assert.equal(cleanSaved({ id: "a b", name: "x", rules: [r] }), null);
  assert.equal(cleanSaved({ id: "a", name: "  ", rules: [r] }), null);
  for (const f of READY) assert.ok(cleanSaved(f), f.name);
});

test("filters: which business fits", () => {
  assert.equal(matches(row(), all({ measure: "views", op: "fell", value: "30" })), true);
  assert.equal(matches(row(), all({ measure: "views", op: "fell", value: "31" })), false);
  assert.equal(matches(row(), all({ measure: "calls", op: "rose", value: "10" })), false, "nothing before: no percent");
  assert.equal(matches(row({ now: null }), all({ measure: "views", op: "below", value: "100" })), false, "not read is not low");
  assert.equal(matches(row(), all({ measure: "mapRank", op: "worse", value: "20" })), true, "not in the first 20 counts as 21");
  assert.equal(matches(row({ map: null }), all({ measure: "mapRank", op: "worse", value: "1" })), false);
  assert.equal(matches(row({ rating: 0, reviews: 0 }), all({ measure: "rating", op: "below", value: "4" })), false, "no reviews is not a bad rating");
  assert.equal(matches(row({ google: { status: "suspended", since: null, checkedAt: null } }), all({ measure: "google", op: "is", value: "problem" })), true);
  assert.equal(matches(row({ google: null }), all({ measure: "google", op: "is", value: "problem" })), false);
  const two: Rule[] = [{ measure: "audit", op: "below", value: "50" }, { measure: "unreplied", op: "atLeast", value: "1" }];
  assert.deepEqual([matches(row(), { match: "all", rules: two }), matches(row(), { match: "any", rules: two })], [false, true]);
  assert.equal(specText({ match: "any", rules: two }), "audit score is below 50 or reviews without a reply are at least 1");
});

test("the status Google gives", () => {
  assert.equal(statusFrom({ hasVoiceOfMerchant: true }), "ok");
  assert.equal(statusFrom({ complyWithGuidelines: { recommendationReason: "BUSINESS_LOCATION_SUSPENDED" } }), "suspended");
  assert.equal(statusFrom({}), "unverified");
  assert.deepEqual([statusFromError(404, ""), statusFromError(403, "PERMISSION_DENIED"), statusFromError(403, "SERVICE_DISABLED"), statusFromError(429, "RATE_LIMIT_EXCEEDED"), statusFromError(500, "")], ["missing", "no_access", null, null, null]);
  assert.deepEqual(settle("ok", null, "suspended"), { status: "suspended", seen: null });
  assert.deepEqual(settle("ok", null, "missing"), { status: "ok", seen: "missing" }, "one odd answer tells nobody");
  assert.deepEqual(settle("ok", "missing", "missing"), { status: "missing", seen: null });
  assert.deepEqual(settle("ok", "missing", "ok"), { status: "ok", seen: null });
});

const days = (n: number, end: string, f: (back: number) => Partial<Day>): Day[] =>
  Array.from({ length: n }, (_, i) => ({ day: addDays(end, i - n + 1), search: 0, maps: 0, calls: 0, website: 0, directions: 0, ...f(n - 1 - i) }));

test("falls: the last 7 filled days against the 4 weeks before", () => {
  assert.deepEqual(dayRows([{ metric: "BUSINESS_IMPRESSIONS_MOBILE_MAPS", date: "2026-12-01", value: 3 }, { metric: "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", date: "2026-12-01", value: 4 }, { metric: "CALL_CLICKS", date: "2026-12-01", value: 1 }] as Parameters<typeof dayRows>[0]),
    [{ day: "2026-12-01", search: 4, maps: 3, calls: 1, website: 0, directions: 0 }]);
  const today = "2026-12-24", late = (back: number) => back < 3; // Google has not filled in the last 3 days
  const d = days(60, "2026-12-23", (b) => (late(b) ? {} : { search: 20, calls: b < 10 ? 1 : 4, website: b < 10 ? 0 : 1 }));
  assert.equal(lastFilled(d, today), "2026-12-20");
  assert.deepEqual(falls(d, today), [{ label: "Calls", from: 28, to: 7, percent: 75 }, { label: "Website clicks", from: 7, to: 0, percent: 100 }]);
  assert.deepEqual(falls(d.slice(-20), today), [], "too few days to compare");
  assert.equal(lastFilled(days(60, "2026-12-23", (b) => (b > 30 ? { calls: 9 } : {})), today), "2026-12-17", "a profile that went silent is not taken for late numbers");
});

test("Search Console: the days asked for", () => {
  const today = "2026-12-24";
  assert.deepEqual(rangeOf({ range: "7" }, today), { days: 7 });
  assert.deepEqual(rangeOf({ range: "8" }, today), { days: 28 });
  assert.deepEqual(rangeOf({ from: "2026-12-01", to: "2026-12-10" }, today), { days: 10, from: "2026-12-01", to: "2026-12-10" });
  for (const q of [{ from: "2026-12-01" }, { from: "2026-12-10", to: "2026-12-01" }, { from: "2026-02-30", to: "2026-03-02" }, { from: "2026-12-01", to: today }, { from: "2020-01-01", to: "2020-02-01" }]) assert.ok(rangeOf(q, today).error, JSON.stringify(q));
  assert.equal(firstDay({ days: 365 }, today), addDays(today, -486), "not further back than Google goes");
  const g = (day: string, clicks: number, impressions: number, position: number) => ({ day, clicks, impressions, position });
  const w = windowed([g("2026-12-18", 1, 10, 5), g("2026-12-19", 2, 30, 1), g("2026-12-21", 3, 10, 5)] as Parameters<typeof windowed>[0], { days: 3 }, today);
  assert.deepEqual([w.from, w.to, w.now.clicks, w.now.position, w.before?.clicks, w.daily.map((x) => x.clicks)], ["2026-12-19", "2026-12-21", 5, 2, 1, [2, 0, 3]]);
  assert.equal(windowed([], { days: 365 }, today).before, null);
  assert.deepEqual(addUp([]), { clicks: 0, impressions: 0, rate: 0, position: null });
});
