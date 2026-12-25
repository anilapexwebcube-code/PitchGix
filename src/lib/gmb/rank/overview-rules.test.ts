import assert from "node:assert/strict";
import { test } from "node:test";
import { almostThere, areaWordsOf, brandWordsOf, change, clickCurve, cleanWords, compare, competing, freshSearches, hasWord, isLocal, lowClicks, months, monthsBack, movers, spans, total, wordPattern, type Row, type SiteDay } from "./overview-rules";
import { addDays, average, bandDays, cleanTags, groupOf, moved, retag } from "./rules";

const row = (key: string, clicks: number, impressions: number, position = 5): Row => ({ key, clicks, impressions, position });

test("position is weighted by views", () => {
  assert.deepEqual(total([{ clicks: 1, impressions: 90, position: 2 }, { clicks: 1, impressions: 10, position: 12 }]), { clicks: 2, impressions: 100, ctr: 0.02, position: 3 });
  assert.equal(total([]).position, null);
});
test("a month back keeps to the last day of a shorter month", () => {
  assert.equal(monthsBack("2026-03-31", 1), "2026-02-28");
  assert.equal(monthsBack("2026-01-15", 1), "2025-12-15");
  assert.equal(monthsBack("2024-02-29", 12), "2023-02-28");
});
test("the three periods to compare with are as long as the period", () => {
  assert.deepEqual(spans("2026-12-23", 7), { now: { from: "2026-12-17", to: "2026-12-23" }, previous: { from: "2026-12-10", to: "2026-12-16" }, month: { from: "2026-11-17", to: "2026-11-23" }, year: { from: "2025-12-17", to: "2025-12-23" } });
});
test("a period older than Google keeps is marked, or left out", () => {
  const c = compare([], "2026-12-23", 28, "2025-12-10");
  assert.equal(c.year.part, true);
  assert.equal(compare([], "2026-12-23", 28, "2026-01-10").year.sum, null);
});
test("months sit next to the same month a year before", () => {
  const d = (day: string, clicks: number): SiteDay => ({ day, clicks, impressions: 10, position: 1 });
  const m = months([d("2026-12-01", 5), d("2025-12-05", 3), d("2026-01-01", 2)], "2026-12-23", "2025-08-24");
  assert.equal(m.length, 12);
  assert.deepEqual([m[11].month, m[11].now.clicks, m[11].before?.clicks, m[11].part], ["2026-12", 5, 3, true]);
  assert.deepEqual([m[0].month, m[0].now.clicks, m[0].before], ["2026-01", 2, null]);
  assert.deepEqual([m[7].month, m[7].beforePart], ["2026-08", true]);
});
test("brand words: the name without what the business does", () => {
  assert.deepEqual(brandWordsOf("brightsmile.example", ["Bright Smile Dental Clinic | Best dentist in Hyderabad"]), ["brightsmile"]);
  assert.deepEqual(brandWordsOf("abc-plumbing.co.uk", []), ["abc plumbing"]);
  assert.deepEqual(brandWordsOf("dental.com", ["Dental"]), []);
  assert.deepEqual(cleanWords(["abc", " Roma  Cafe ", "romacafe"]), ["roma cafe"]);
});
test("a brand word is found with and without spaces, and the pattern says the same", () => {
  const re = new RegExp(wordPattern(["bright smile"]));
  for (const [q, is] of [["bright smile reviews", true], ["brightsmile", true], ["bright-smile dental", true], ["smile bright", false]] as const) { assert.equal(hasWord(q, ["bright smile"]), is, q); assert.equal(re.test(q), is, q); }
  assert.equal(wordPattern([]), "");
});
test("local searches: near me, or the city", () => {
  assert.deepEqual(areaWordsOf(["Hyderabad", "Plot 12, 3rd Floor, Gachibowli, Hyderabad, Telangana 500032, India"]), ["hyderabad", "gachibowli", "telangana"]);
  assert.equal(isLocal("dentist near me", []), true);
  assert.equal(isLocal("dentist gachibowli", ["gachibowli"]), true);
  assert.equal(isLocal("dentist nearsighted", []), false);
});
test("winners and losers, with new and lost searches", () => {
  const m = movers([row("a", 10, 1), row("b", 1, 1), row("new", 4, 1)], [row("a", 3, 1), row("b", 6, 1), row("gone", 9, 1)], "clicks");
  assert.deepEqual(m.up, [{ key: "a", now: 10, before: 3 }, { key: "new", now: 4, before: 0 }]);
  assert.deepEqual(m.down, [{ key: "gone", now: 0, before: 9 }, { key: "b", now: 1, before: 6 }]);
});
test("chances come from the website's own click rate, and stay silent without it", () => {
  const at3 = Array.from({ length: 5 }, (_, i) => row(`t${i}`, 10, 100, 3)), at8 = Array.from({ length: 5 }, (_, i) => row(`e${i}`, 4, 100, 8));
  const poor = row("poor", 0, 200, 8), rows = [...at3, ...at8, poor], curve = clickCurve(rows);
  assert.equal(curve.get(3), 0.1);
  assert.equal(almostThere(rows, curve)[0].key, "poor");
  assert.equal(almostThere(rows, curve)[0].gain, 20);
  assert.equal(almostThere([poor], new Map())[0].gain, null);
  assert.deepEqual(lowClicks(rows, curve).map((r) => r.key), ["poor"]);
  assert.deepEqual(lowClicks([poor], new Map()), []);
});
test("the click curve never rises with a lower place", () => {
  const rows = [...Array.from({ length: 5 }, (_, i) => row(`a${i}`, 2, 100, 2)), ...Array.from({ length: 5 }, (_, i) => row(`b${i}`, 30, 100, 3))];
  assert.equal(clickCurve(rows).get(3), 0.02);
});
test("new searches need five views and no row before", () => {
  assert.deepEqual(freshSearches([row("x", 0, 4), row("y", 0, 5), row("z", 0, 50)], [row("z", 0, 1)]).map((r) => r.key), ["y"]);
});
test("pages compete when each has a tenth of the views", () => {
  const p = (key: string, page: string, impressions: number) => ({ ...row(key, 0, impressions), page });
  const c = competing([p("a", "/1", 60), p("a", "/2", 35), p("a", "/3", 5), p("b", "/1", 95), p("b", "/2", 5), p("c", "/1", 4), p("c", "/2", 5)]);
  assert.deepEqual(c.map((x) => [x.query, x.pages.map((y) => y.page)]), [["a", ["/1", "/2"]]]);
});
test("change is a percent, and none from zero", () => { assert.equal(change(15, 10), 50); assert.equal(change(5, 0), null); });

test("tags: no doubles, taken away and added in one go", () => {
  assert.deepEqual(cleanTags([" Dental ", "dental", "", "A  b"]), ["Dental", "A b"]);
  assert.deepEqual(retag(["Dental", "Pune"], ["VIP"], ["pune"]), ["Dental", "VIP"]);
});
test("six groups, days without a row, movers and the average", () => {
  assert.deepEqual([3.4, 3.5, 10, 50.2, 100, 101].map(groupOf), [0, 1, 1, 3, 4, 5]);
  assert.deepEqual(bandDays(new Map([["2026-12-02", [1, 0, 0, 0, 0, 1]]]), 3, "2026-12-02", 2).map((d) => [d.day, d.none]), [[addDays("2026-12-02", -1), 3], ["2026-12-02", 1]]);
  assert.deepEqual(moved([{ d7: null }, { d7: { by: 2, thin: false } }, { d7: { by: 0, thin: false } }]), { up: 1, same: 1, down: 0, none: 1 });
  assert.equal(average([1, null, 4]), 2.5);
});
