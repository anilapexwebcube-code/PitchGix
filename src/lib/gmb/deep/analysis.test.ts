import assert from "node:assert/strict";
import { test } from "node:test";
import { score } from "../checks";
import type { GridBusiness, GridConfig, KeywordData, ScanBiz } from "../grid/types";
import type { CheckOutcome } from "../types";
import { categoryFit, deepReport, fieldOf, gradeOf, median, softSpots, type KeywordRun } from "./analysis";
import type { DeepRival } from "./types";

const biz = (name: string, placeId: string, reviews: number, rating = 4.5, category = "Dentist"): ScanBiz =>
  ({ name, placeId, cid: "", address: "", category, rating, reviews, lat: 0, lng: 0 });
const ME: GridBusiness = { name: "Smile Clinic", placeId: "me", cid: "", address: "", category: "Dentist", website: "", mapsUrl: "", rating: 4.6, reviews: 80, lat: 0, lng: 0, country: "in" };
const A = biz("Alpha Dental", "a", 300), B = biz("Beta Dental", "b", 40, 4.2, "Cosmetic dentist");

// four points; Google's order at each, as indexes into biz [me, A, B]
const data = (orders: number[][]): KeywordData => ({
  biz: [{ ...ME }, A, B] as ScanBiz[],
  points: orders.map((list) => ({ s: 1 as const, list, rank: list.indexOf(0) < 0 ? null : list.indexOf(0) + 1 })),
});
const runs: KeywordRun[] = [
  { keyword: "dentist", done: true, data: data([[0, 1, 2], [1, 2, 0], [1, 2], [2, 1, 0]]) },
  { keyword: "dental clinic", done: true, data: data([[1, 0], [1, 2, 0], [1, 2], [0, 1]]) },
];
const config: GridConfig = { business: ME, lat: 0, lng: 0, unit: "km", shape: "square", size: 2, spacingM: 1000, polygon: [], skipped: [],
  points: [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 }, { lat: 0.01, lng: 0 }, { lat: 0.01, lng: 0.01 }], keywords: ["dentist", "dental clinic"] };
const rival = (b: ScanBiz, target = false): DeepRival => ({ ...b, target, details: null, site: null });

test("the field counts top-3 searches over every keyword, the business itself included", () => {
  const f = fieldOf(ME, runs, [rival(A, true)]);
  const you = f.find((x) => x.you)!, a = f.find((x) => x.placeId === "a")!;
  assert.equal(you.measured, 8);
  // you: dentist #1,#3,–,#3 → 3; dental clinic #2,#3,–,#1 → 3
  assert.equal(you.top3, 6);
  assert.equal(a.top3, 8);
  assert.equal(a.sharePct, 100);
  assert.ok(a.target && a.picked);
  assert.equal(f[0].placeId, "a", "most top-3 searches first");
  // not shown counts as 21: (1+3+21+3+2+3+21+1)/8
  assert.equal(you.avg, 6.9);
});

test("a picked rival that Google never showed is still in the field, with no wins", () => {
  const ghost = biz("Gamma", "g", 10);
  const f = fieldOf(ME, runs, [rival(ghost)]);
  const g = f.find((x) => x.placeId === "g")!;
  assert.equal(g.top3, 0);
  assert.equal(g.avg, 21);
});

test("soft spots: a top-3 business with fewer reviews than you makes the point winnable", () => {
  const s = softSpots(runs[0].data, ME, 80);
  // point 3: top 3 are A (300) and B (40) and you are not there → B is weaker: soft
  assert.deepEqual(s, ["hold", "hold", "soft", "hold"]);
  const strong = softSpots(data([[1, 1, 1]]), ME, 80);
  assert.deepEqual(strong, ["hard"]);
  assert.deepEqual(softSpots(runs[0].data, ME, null).slice(2, 3), ["hard"], "without your review count nothing is called soft");
});

test("categories are weighted by top-3 wins and the missing ones are named", () => {
  const f = fieldOf(ME, runs, []);
  const fit = categoryFit(f, [], ["Dentist"]);
  assert.equal(fit.categories[0].name, "Dentist");
  assert.ok(fit.categories[0].yours);
  assert.deepEqual(fit.missing, ["Cosmetic dentist"]);
});

test("median and grade", () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(gradeOf(91), "A");
  assert.equal(gradeOf(44), "F");
  assert.equal(gradeOf(null), "–");
});

test("the report replaces the audit's map pillar with the grid and plans the failed checks", () => {
  const checks: CheckOutcome[] = [
    { key: "profile_description", pillar: "profile", label: "Description", status: "fail", severity: "warning", evidence: "No description." },
    { key: "profile_hours", pillar: "profile", label: "Hours", status: "pass", severity: "critical", evidence: "Set." },
    { key: "map_rank", pillar: "map", label: "Rank", status: "fail", severity: "critical", evidence: "Not in top 3." },
  ];
  const r = deepReport({ me: ME, config, runs, rivals: [rival(A, true)], audit: score(checks), myCategories: ["Dentist"], mySite: null, goal: "visibility" });
  assert.equal(r.pillars.find((p) => p.pillar === "map")!.score, 75, "6 of 8 searches in the top 3");
  assert.equal(r.pillars.find((p) => p.pillar === "profile")!.score, 60, "hours (3) pass, description (2) fails");
  assert.ok(!r.plan.week.concat(r.plan.month).some((i) => i.key === "map_rank"), "the audit's own map check is replaced by the grid");
  assert.ok(r.plan.week.concat(r.plan.month).some((i) => i.key === "profile_description" && (i.points ?? 0) > 0));
  assert.ok(r.findings.some((f) => f.key === "target"), "the one to beat wins more searches");
  assert.ok(r.findings.some((f) => f.key === "reviews:median"));
  assert.ok(r.plan.projected! > r.score!);
  assert.equal(r.market.leader?.placeId, "a");
});
