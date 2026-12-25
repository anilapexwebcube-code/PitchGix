import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL_RULES, NO_MAP_RULES, addDays, bandDays, cleanKeywords, countryOf, lineOf, mapEvents, replay, samePage, siteName, type Day, type RuleSet } from "./rules";

const START = "2026-11-01", A = "https://a.com/x", B = "https://a.com/y";
/** One number per day from START; null = Google did not show the keyword. */
const days = (ps: (number | null)[], page: string | ((i: number) => Day["pages"]) = A): Day[] =>
  ps.flatMap((p, i) => (p == null ? [] : [{ day: addDays(START, i), position: p, clicks: 1, impressions: 100, pages: typeof page === "string" ? [{ page, impressions: 100 }] : page(i) }]));
const run = (ps: (number | null)[], o: { threshold?: number; rules?: Partial<RuleSet>; target?: string; page?: Parameters<typeof days>[1]; seenBefore?: boolean } = {}) =>
  replay(days(ps, o.page), { latest: addDays(START, ps.length - 1), threshold: o.threshold ?? 5, target: o.target, seenBefore: o.seenBefore ?? true, rules: { ...ALL_RULES, ...o.rules } })
    .map((e) => ({ rule: e.rule, i: Math.round((Date.parse(e.day) - Date.parse(START)) / 864e5), up: e.up, from: e.from, to: e.to, text: e.text }));
const flat = (n: number, v: number | null) => Array<number | null>(n).fill(v);

test("one odd day is never an alert", () => {
  assert.deepEqual(run([...flat(10, 8), 25, ...flat(10, 8)]), []);
});
test("a crossing is told once, on the second day, with the place before it", () => {
  assert.deepEqual(run([...flat(10, 8), 12, ...flat(12, 12)]), [{ rule: "cross", i: 11, up: false, from: 8, to: 12, text: "Dropped out of the top 10" }]);
  assert.deepEqual(run([...flat(10, 12), ...flat(12, 9)]).map((e) => [e.rule, e.i, e.up, e.text]), [["cross", 11, true, "Entered the top 10"]]);
});
test("several lines at once give one alert: the best one entered, the lowest one left", () => {
  assert.deepEqual(run([...flat(10, 2), ...flat(12, 30)]).map((e) => e.text), ["Dropped out of the top 20"]);
  assert.deepEqual(run([...flat(10, 30), ...flat(12, 2)]).map((e) => e.text), ["Entered the top 3"]);
});
test("a position around a line does not alert every day", () => {
  assert.deepEqual(run([...flat(8, 9), 11, 10, 11, 9, 11, 10, 9]), []);
});
test("a move counts against 7 days before, once, and again only after another move", () => {
  assert.deepEqual(run([...flat(10, 40), ...flat(14, 30)]).map((e) => [e.rule, e.i, e.from, e.to, e.text]), [["move", 11, 40, 30, "Moved up 10 places"]]);
  assert.deepEqual(run([...flat(10, 40), ...flat(4, 34), ...flat(14, 28)]).map((e) => e.i), [11, 15]);
  assert.deepEqual(run([...flat(10, 40), ...flat(14, 36)]), []);
  assert.deepEqual(run([...flat(10, 40), ...flat(14, 36)], { threshold: 4 }).length, 1);
});
test("with crossings switched off the same change is told as a move", () => {
  assert.deepEqual(run([...flat(10, 8), ...flat(12, 15)], { rules: { cross: false } }).map((e) => [e.rule, e.text]), [["move", "Moved down 7 places"]]);
});
test("vanished after two days without a position, and back after two days with one", () => {
  assert.deepEqual(run([...flat(10, 6), ...flat(5, null), 7, 7, 7]).map((e) => [e.rule, e.i, e.up]), [["vanished", 11, false], ["vanished", 16, true]]);
  assert.deepEqual(run([...flat(10, 6), null, 6, 6]), []);
  assert.deepEqual(run([6, null, null, null, null, 6, null, null, null]), [], "a keyword that is rarely shown does not vanish");
});
test("a first position is told once, and not when Google showed it before", () => {
  assert.deepEqual(run([null, null, 14, 14, 14], { seenBefore: false }).map((e) => [e.rule, e.i]), [["fresh", 3]]);
  assert.deepEqual(run([null, null, 14, 14, 14]), []);
});
test("wrong page needs a target and two days", () => {
  const page = (i: number) => [{ page: i < 6 ? A : B, impressions: 100 }];
  assert.deepEqual(run(flat(12, 5), { page, rules: { split: false } }), []);
  assert.deepEqual(run(flat(12, 5), { page, rules: { split: false }, target: "http://www.a.com/x/" }).map((e) => [e.rule, e.i]), [["wrongPage", 7]]);
});
test("a split is told once", () => {
  const page = (i: number) => (i < 8 ? [{ page: A, impressions: 100 }] : [{ page: A, impressions: 50 }, { page: B, impressions: 50 }]);
  assert.deepEqual(run(flat(20, 5), { page }).map((e) => [e.rule, e.text]), [["split", "Split between 2 of your pages"]]);
});
test("days after the last published one are not looked at", () => {
  const rows = days([...flat(10, 8), ...flat(5, 15)]);
  assert.deepEqual(replay(rows, { latest: addDays(START, 10), threshold: 5, rules: ALL_RULES, seenBefore: true }), []);
});
test("the same history gives the same events, so a missed check loses nothing", () => {
  const ps = [...flat(10, 8), ...flat(10, 15), ...flat(10, 4)];
  const all = run(ps), short = run(ps.slice(0, 20));
  assert.deepEqual(all.slice(0, short.length), short);
  assert.equal(all.length, 2);
});
test("the table: changes only between reported days, few views are marked", () => {
  const rows = days([10, 10, null, 9, 8, 8, 8, 6]);
  rows.at(-1)!.impressions = 4;
  const l = lineOf(rows, addDays(START, 7));
  assert.deepEqual([l.position, l.d1, l.d3, l.d7, l.d30], [6, { by: 2, thin: true }, { by: 2, thin: true }, { by: 4, thin: true }, null]);
  assert.equal(lineOf(rows, addDays(START, 60)).position, null);
  assert.deepEqual(bandDays([rows, days([1, 1])], addDays(START, 1), 2).map((d) => d.counts), [[1, 1, 0, 0], [1, 1, 0, 0]]);
});
test("map scans: percent, percentage points and places", () => {
  const on = { ...NO_MAP_RULES, voiceDrop: { on: true, by: 15 }, top3Rise: { on: true, by: 15 }, rankWorse: { on: true, by: 2 } };
  const s = (voice: number, top3Pct: number, avg: number) => ({ voice, top3Pct, avg });
  assert.deepEqual(mapEvents(s(40, 20, 5), s(34, 34, 6.9), on).map((e) => e.rule), ["voiceDrop"]);
  assert.deepEqual(mapEvents(s(40, 20, 5), s(35, 35, 7), on).map((e) => e.rule), ["top3Rise", "rankWorse"]);
  assert.deepEqual(mapEvents(s(40, 20, 5), s(0, 0, 21), NO_MAP_RULES), []);
});
test("small helpers", () => {
  assert.deepEqual(cleanKeywords([" Plumber  Denver ", "plumber denver", "", "x"]), ["plumber denver", "x"]);
  assert.equal(countryOf("en-IN"), "ind"); assert.equal(countryOf("hi"), "");
  assert.equal(siteName("sc-domain:a.com"), "a.com"); assert.equal(siteName("https://www.a.com/"), "a.com");
  assert.ok(samePage("https://A.com/x/?a=1", "http://www.a.com/x?a=1")); assert.ok(!samePage("https://a.com/x", "https://a.com/X"));
});
