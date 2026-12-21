// What a deep audit finds, worked out from what was measured: the audit's checks, the grid scan of every keyword
// and the rivals' listings. Pure: no database, no network, so the report, the PDF and the tests share it.
// Nothing here is estimated: a number that was not measured is left out, never filled with a guess.
import { PILLARS, checkDef, gainIfFixed, score as scoreChecks, SEVERITY_ORDER } from "../checks";
import { findMe, myRanks, rankStats, ranksOf, type RankStats } from "../grid/stats";
import { OK, type GridBusiness, type GridConfig, type KeywordData } from "../grid/types";
import type { AuditSummary, CheckOutcome, Pillar, Severity, WebsiteData } from "../types";
import type { DeepGoal, DeepRival } from "./types";

export type KeywordRun = { keyword: string; data: KeywordData; done: boolean };

/** One business seen on the grid, over every keyword. */
export type FieldBiz = {
  key: string; name: string; placeId: string; cid: string; category: string;
  rating: number | null; reviews: number | null; photo?: string;
  you: boolean; picked: boolean; target: boolean;
  /** searches (point × keyword) where it was in the top 3, out of every measured search */
  top3: number; measured: number; sharePct: number;
  /** average rank over every measured search, not shown = 21 */
  avg: number | null;
  /** keywords where it showed at least once */
  keywords: number;
};

export type KeywordView = { keyword: string; stats: RankStats; ranks: (number | null | undefined)[]; leader: FieldBiz | null; soft: SoftSpot[] };

/** A point where you are not in the top 3 but a business that is has fewer reviews than you: a block a push can win. */
export type SoftSpot = "hold" | "soft" | "hard" | "none";

export type Finding = { key: string; severity: Severity; pillar: Pillar; title: string; detail: string; fix: string };

/** `found`: what was measured; `fix`: what to do. `when`: a quick fix this week, or longer work this month. */
export type PlanItem = { key: string; title: string; found: string; fix: string; severity: Severity; pillar: Pillar; points: number | null; source: "check" | "finding"; when: "week" | "month" };

export type DeepReport = {
  score: number | null; grade: string; coverage: number;
  pillars: { pillar: Pillar; label: string; score: number | null }[];
  keywords: KeywordView[];
  field: FieldBiz[];
  you: FieldBiz;
  market: { medianReviews: number | null; medianRating: number | null; leader: FieldBiz | null; businesses: number };
  categories: { name: string; wins: number; sharePct: number; yours: boolean }[];
  missingCategories: string[];
  findings: Finding[];
  plan: { week: PlanItem[]; month: PlanItem[]; projected: number | null };
  searches: { measured: number; total: number };
};

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const keyOf = (b: { placeId: string; cid: string; name: string }) => b.placeId || (b.cid ? `cid:${b.cid}` : `name:${plain(b.name)}`);
const sameBiz = (a: { placeId: string; cid: string; name: string }, b: { placeId: string; cid: string; name: string }) =>
  (!!a.placeId && a.placeId === b.placeId) || (!!a.cid && a.cid === b.cid) || (!a.placeId && !a.cid && plain(a.name) === plain(b.name));

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
}

export const gradeOf = (score: number | null) =>
  score == null ? "–" : score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 45 ? "D" : "F";

/** Every business on the grid over all keywords, most top-3 searches first. The business itself is always in it. */
export function fieldOf(me: GridBusiness, runs: KeywordRun[], rivals: DeepRival[]): FieldBiz[] {
  const all = new Map<string, FieldBiz>();
  const measuredAll = runs.reduce((s, r) => s + r.data.points.filter((p) => p.s === OK).length, 0);
  const row = (b: { name: string; placeId: string; cid: string; category: string; rating: number | null; reviews: number | null; photo?: string }, you: boolean) => {
    const k = you ? "you" : keyOf(b);
    let r = all.get(k);
    if (!r) {
      const pick = you ? undefined : rivals.find((x) => sameBiz(x, b));
      r = { key: k, name: b.name, placeId: b.placeId, cid: b.cid, category: b.category, rating: b.rating, reviews: b.reviews, photo: b.photo,
        you, picked: !!pick, target: !!pick?.target, top3: 0, measured: measuredAll, sharePct: 0, avg: null, keywords: 0 };
      all.set(k, r);
    }
    return r;
  };
  const you = row(me, true);
  for (const run of runs) {
    const d = run.data, mine = findMe(d.biz, me);
    const seen = new Set<string>();
    d.biz.forEach((b, i) => {
      const r = i === mine ? you : row(b, false);
      const ranks = i === mine ? myRanks(d) : ranksOf(d, i);
      for (const x of ranks) if (x != null && x <= 3) r.top3++;
      if (ranks.some((x) => x != null)) seen.add(r.key);
    });
    if (mine < 0) for (const x of myRanks(d)) if (x != null && x <= 3) you.top3++;
    for (const k of seen) all.get(k)!.keywords++;
  }
  // average rank over every measured search: a search where it does not show counts as 21
  for (const r of all.values()) {
    let sum = 0, n = 0;
    for (const run of runs) {
      const d = run.data, mine = findMe(d.biz, me);
      const i = r.you ? mine : d.biz.findIndex((b) => keyOf(b) === r.key);
      const ranks = r.you ? myRanks(d) : i < 0 ? d.points.map((p) => (p.s === OK ? null : undefined)) : ranksOf(d, i);
      for (const x of ranks) if (x !== undefined) { sum += x ?? 21; n++; }
    }
    r.avg = n ? Math.round((sum / n) * 10) / 10 : null;
    r.sharePct = measuredAll ? Math.round((r.top3 / measuredAll) * 100) : 0;
  }
  // picked rivals Google never showed still belong in the head-to-head
  for (const p of rivals) if (![...all.values()].some((r) => !r.you && sameBiz(p, r))) {
    all.set(keyOf(p), { key: keyOf(p), name: p.name, placeId: p.placeId, cid: p.cid, category: p.category, rating: p.rating, reviews: p.reviews, photo: p.photo,
      you: false, picked: true, target: p.target, top3: 0, measured: measuredAll, sharePct: 0, avg: measuredAll ? 21 : null, keywords: 0 });
  }
  return [...all.values()]
    .sort((a, b) => b.top3 - a.top3 || (a.avg ?? 99) - (b.avg ?? 99) || (b.reviews ?? 0) - (a.reviews ?? 0));
}

/** For each point: you hold the top 3, it is soft (a top-3 business there has fewer reviews than you), hard, or not measured. */
export function softSpots(d: KeywordData, me: GridBusiness, myReviews: number | null): SoftSpot[] {
  const mine = findMe(d.biz, me);
  return d.points.map((p) => {
    if (p.s !== OK) return "none";
    if (p.rank != null && p.rank <= 3) return "hold";
    if (myReviews == null) return "hard";
    const top = p.list.slice(0, 3).filter((i) => i !== mine).map((i) => d.biz[i]);
    return top.some((b) => b.reviews != null && b.reviews < myReviews) ? "soft" : "hard";
  });
}

/** Categories the top-3 businesses use, weighted by how many top-3 searches they won. */
export function categoryFit(field: FieldBiz[], rivals: DeepRival[], mine: string[]) {
  const wins = new Map<string, number>();
  let total = 0;
  for (const b of field) {
    if (b.you || !b.top3) continue;
    const r = rivals.find((x) => sameBiz(x, b));
    const cats = r?.details?.categories.length ? r.details.categories : b.category ? [b.category] : [];
    for (const c of new Set(cats.map((x) => x.trim()).filter(Boolean))) wins.set(c, (wins.get(c) ?? 0) + b.top3);
    total += b.top3;
  }
  const own = new Set(mine.map(plain));
  const categories = [...wins.entries()].map(([name, w]) => ({ name, wins: w, sharePct: total ? Math.round((w / total) * 100) : 0, yours: own.has(plain(name)) }))
    .sort((a, b) => b.wins - a.wins).slice(0, 10);
  return { categories, missing: categories.filter((c) => !c.yours && c.sharePct >= 25).map((c) => c.name) };
}

const n0 = (n: number) => n.toLocaleString("en-US");

/** Problems only the deep audit can see: the grid, the market and the rivals. */
export function findingsOf(r: Omit<DeepReport, "findings" | "plan" | "score" | "grade" | "coverage" | "pillars">, rivals: DeepRival[], mySite: WebsiteData | null): Finding[] {
  const out: Finding[] = [];
  const you = r.you;
  for (const k of r.keywords) {
    if (!k.stats.measured) continue;
    if (k.stats.top3Pct < 50) out.push({
      key: `kw:${k.keyword}`, severity: k.stats.top3Pct < 20 ? "critical" : "warning", pillar: "map",
      title: `In the top 3 at ${k.stats.top3Pct}% of the map for “${k.keyword}”`,
      detail: `${k.stats.top3} of ${k.stats.measured} points. Average rank ${k.stats.avg ?? "–"}.${k.leader && !k.leader.you ? ` ${k.leader.name} leads this keyword.` : ""}`,
      fix: `Put “${k.keyword}” in the services and description, answer reviews that mention it, and build a page for it on the website.`,
    });
    const soft = k.soft.filter((s) => s === "soft").length;
    if (soft) out.push({
      key: `soft:${k.keyword}`, severity: "minor", pillar: "map",
      title: `${soft} soft ${soft === 1 ? "block" : "blocks"} to win for “${k.keyword}”`,
      detail: "At these points a business in the top 3 has fewer reviews than you, so you can overtake it.",
      fix: "Aim local posts, photos with that area's name, and review requests from customers there.",
    });
  }
  const { medianReviews, medianRating, leader } = r.market;
  if (you.reviews != null && medianReviews != null && you.reviews < medianReviews) out.push({
    key: "reviews:median", severity: you.reviews < medianReviews / 2 ? "critical" : "warning", pillar: "reviews",
    title: `${n0(you.reviews)} reviews against a market median of ${n0(medianReviews)}`,
    detail: `${n0(Math.ceil(medianReviews - you.reviews))} more to reach the median of the businesses in the top 3.${leader && leader.reviews != null && !leader.you ? ` The leader, ${leader.name}, has ${n0(leader.reviews)}.` : ""}`,
    fix: "Ask every happy customer with the review link or QR code, and reply to every review.",
  });
  if (you.rating != null && medianRating != null && you.rating < medianRating) out.push({
    key: "rating:median", severity: you.rating < medianRating - 0.3 ? "warning" : "minor", pillar: "reviews",
    title: `Rating ${you.rating} against a market median of ${medianRating}`,
    detail: "Searchers compare stars in the map pack before they call.",
    fix: "Answer every low review calmly, fix the cause, and ask recent happy customers for a review.",
  });
  if (r.missingCategories.length) out.push({
    key: "categories", severity: "warning", pillar: "profile",
    title: `The top 3 use ${r.missingCategories.length === 1 ? "a category" : "categories"} you do not`,
    detail: r.missingCategories.map((c) => `“${c}”`).join(", "),
    fix: "Add the ones that describe what the business really does as additional categories. Never add one that does not fit.",
  });
  const target = r.field.find((b) => b.target);
  if (target && target.top3 > you.top3) out.push({
    key: "target", severity: "warning", pillar: "map",
    title: `${target.name} wins ${target.sharePct}% of searches, you win ${you.sharePct}%`,
    detail: `Average rank ${target.avg ?? "–"} against your ${you.avg ?? "–"}.${target.reviews != null && you.reviews != null ? ` Reviews ${n0(target.reviews)} against your ${n0(you.reviews)}.` : ""}`,
    fix: "Close the gaps in the head-to-head table first: these are the differences Google and searchers see.",
  });
  const read = rivals.filter((x) => x.site);
  const withSchema = read.filter((x) => x.site!.localBusinessSchema).length;
  if (mySite && !mySite.localBusinessSchema && withSchema) out.push({
    key: "rival-schema", severity: "minor", pillar: "website",
    title: `${withSchema} of ${read.length} rivals mark their website up as a local business`,
    detail: "Your website has no LocalBusiness structured data.",
    fix: "Add LocalBusiness JSON-LD with the same name, address and phone as the profile.",
  });
  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

const GOAL_FIRST: Record<DeepGoal, Pillar[]> = {
  visibility: ["map", "profile"], calls: ["reviews", "profile", "website"], beat: ["map", "reviews"], basics: ["profile", "website"],
};

/** The whole report. `audit` is null until the audit has finished. */
export function deepReport(o: {
  me: GridBusiness; config: GridConfig; runs: KeywordRun[]; rivals: DeepRival[];
  audit: AuditSummary | null; myCategories: string[]; mySite: WebsiteData | null; goal: DeepGoal;
}): DeepReport {
  const field = fieldOf(o.me, o.runs, o.rivals);
  const you = field.find((b) => b.you)!;
  const keywords: KeywordView[] = o.runs.map((run) => {
    const ranks = myRanks(run.data), stats = rankStats(ranks);
    const leaders = fieldOf(o.me, [run], o.rivals);
    return { keyword: run.keyword, stats, ranks, leader: leaders[0]?.top3 ? leaders[0] : null, soft: softSpots(run.data, o.me, you.reviews) };
  });
  const winners = field.filter((b) => !b.you && b.top3 > 0);
  const market = {
    medianReviews: median(winners.map((b) => b.reviews).filter((x): x is number => x != null)),
    medianRating: median(winners.map((b) => b.rating).filter((x): x is number => x != null)),
    leader: field[0]?.top3 ? field[0] : null,
    businesses: field.length - 1,
  };
  const fit = categoryFit(field, o.rivals, o.myCategories);
  const base = { keywords, field, you, market, categories: fit.categories, missingCategories: fit.missing,
    searches: { measured: you.measured, total: o.runs.reduce((s, r) => s + r.data.points.length, 0) } };
  const findings = findingsOf(base, o.rivals, o.mySite);

  // the map pillar comes from the full grid of every keyword instead of the audit's small one
  const mapScore = you.measured ? you.sharePct : null;
  const checks: CheckOutcome[] = o.audit ? o.audit.checks.filter((c) => c.pillar !== "map") : [];
  const auditScore = o.audit ? scoreChecks(checks) : null;
  const pillars = PILLARS.map((p) => ({ pillar: p.key, label: p.label,
    score: p.key === "map" ? mapScore : auditScore?.pillars.find((x) => x.pillar === p.key)?.score ?? null }));

  // the plan: failed checks with the exact points they add, then what the grid and the rivals show
  const failed = auditScore ? auditScore.checks.filter((c) => c.status === "fail") : [];
  const first = GOAL_FIRST[o.goal];
  const rank = (p: Pillar) => { const i = first.indexOf(p); return i < 0 ? first.length : i; };
  const items: PlanItem[] = [
    ...failed.map((c): PlanItem => {
      const def = checkDef(c.key);
      return { key: c.key, title: c.label, found: c.evidence, fix: def?.steps[0] ?? "", severity: c.severity, pillar: c.pillar,
        points: auditScore ? gainIfFixed(auditScore, c.key) : null, source: "check", when: def?.when ?? "month" };
    }),
    ...findings.map((f): PlanItem => ({ key: f.key, title: f.title, found: f.detail, fix: f.fix, severity: f.severity, pillar: f.pillar,
      points: null, source: "finding", when: f.severity === "critical" ? "week" : "month" })),
  ].sort((a, b) => rank(a.pillar) - rank(b.pillar) || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (b.points ?? 0) - (a.points ?? 0));
  const week = items.filter((i) => i.when === "week");
  const month = items.filter((i) => i.when === "month");
  // the total once every failed check passes, with the map as measured today
  const weighted = (ps: { pillar: Pillar; score: number | null }[]) => {
    const s = ps.filter((p) => p.score != null), w = s.reduce((x, p) => x + PILLARS.find((y) => y.key === p.pillar)!.weight, 0);
    return w ? Math.round(s.reduce((x, p) => x + p.score! * PILLARS.find((y) => y.key === p.pillar)!.weight, 0) / w) : null;
  };
  const total = weighted(pillars);
  const fixed = auditScore ? scoreChecks(auditScore.checks.map((c) => (c.status === "fail" ? { ...c, status: "pass" as const } : c))) : null;
  const projected = fixed ? weighted(pillars.map((p) => (p.pillar === "map" ? p : { ...p, score: fixed.pillars.find((x) => x.pillar === p.pillar)?.score ?? null }))) : null;

  const coverage = o.audit ? Math.round((checks.filter((c) => c.status !== "na").length + (mapScore != null ? 1 : 0)) / (checks.length + 1) * 100) : 0;
  return {
    ...base, findings, score: total, grade: gradeOf(total), coverage, pillars,
    plan: { week, month, projected },
  };
}
