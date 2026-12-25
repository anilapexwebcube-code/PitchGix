import "server-only";
// Reading keyword positions from Search Console for Rank alerts.
import { analytics, type GoogleLink } from "@/lib/site-audit/google";
import { HISTORY, compare, almostThere, clickCurve, competing, freshSearches, isLocal, lowClicks, months, movers, splitOf, spans, topSearch, total, wordPattern, type Overview, type PairRow, type Row, type SiteDay } from "./overview-rules";
import { addDays, type Day, type Device } from "./rules";

const PAGE = 25_000;
export type Where = { country: string; device: Device };
type Filter = { dimension: string; operator: string; expression: string };
const filters = (w: Where, regex?: string, more: Filter[] = []) => {
  const f = [
    ...(w.country ? [{ dimension: "country", operator: "equals", expression: w.country }] : []),
    ...(w.device ? [{ dimension: "device", operator: "equals", expression: w.device }] : []),
    ...(regex ? [{ dimension: "query", operator: "includingRegex", expression: regex }] : []),
    ...more,
  ];
  return f.length ? { dimensionFilterGroups: [{ groupType: "and", filters: f }] } : {};
};

/** Google has no "one of these searches" filter: they go in as patterns, each under its 4,096 letters. */
export function patterns(keywords: string[]): string[] {
  const out: string[] = [];
  let part: string[] = [], size = 0;
  for (const k of keywords) {
    const p = k.replace(/[\\^$.|?*+()[\]{}]/g, "\\$&");
    if (part.length && size + p.length + 1 > 3_800) { out.push(`^(${part.join("|")})$`); part = []; size = 0; }
    part.push(p); size += p.length + 1;
  }
  if (part.length) out.push(`^(${part.join("|")})$`);
  return out;
}

async function all(link: GoogleLink, site: string, body: object, pages = 12) {
  const rows: NonNullable<Awaited<ReturnType<typeof analytics>>["rows"]> = [];
  for (let startRow = 0; startRow < PAGE * pages; startRow += PAGE) {
    const got = (await analytics(link, site, { ...body, rowLimit: PAGE, startRow })).rows ?? [];
    rows.push(...got);
    if (got.length < PAGE) break;
  }
  return rows;
}

/**
 * The last day Google has finished for the whole website. A website that nobody saw has no rows, so after six days
 * a day counts as finished anyway: a website that fell out of Google must still be noticed.
 */
export async function latestDay(link: GoogleLink, site: string, today: string): Promise<string> {
  const r = await analytics(link, site, { startDate: addDays(today, -14), endDate: addDays(today, -1), dimensions: ["date"], rowLimit: 20 });
  const last = (r.rows ?? []).map((x) => x.keys?.[0] ?? "").sort().at(-1) ?? "", floor = addDays(today, -6);
  return last > floor ? last : floor;
}

/** Every keyword's days: Google's own average position for the search, and the pages it showed. */
export async function keywordDays(link: GoogleLink, site: string, keywords: string[], from: string, to: string, w: Where): Promise<Map<string, Day[]>> {
  const out = new Map<string, Map<string, Day>>(keywords.map((k) => [k, new Map()]));
  for (const regex of patterns(keywords)) {
    const base = { startDate: from, endDate: to, ...filters(w, regex) };
    // two reports: with the page in it, Google counts each page's own position instead of the website's best one
    const [byQuery, byPage] = await Promise.all([all(link, site, { ...base, dimensions: ["query", "date"] }), all(link, site, { ...base, dimensions: ["query", "date", "page"] })]);
    for (const r of byQuery) {
      const [q, day] = r.keys ?? [];
      if (day) out.get(q)?.set(day, { day, position: Math.round(r.position * 100) / 100, clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), pages: [] });
    }
    for (const r of byPage) {
      const [q, day, page] = r.keys ?? [];
      if (page) out.get(q)?.get(day)?.pages.push({ page, impressions: Math.round(r.impressions) });
    }
  }
  return new Map([...out].map(([k, m]) => [k, [...m.values()].map((d) => ({ ...d, pages: d.pages.sort((a, b) => b.impressions - a.impressions).slice(0, 5) }))]));
}

export type Suggestion = { query: string; position: number; impressions: number; clicks: number };
/** The searches that already show the website, most views first: the last 90 days. */
export async function topSearches(link: GoogleLink, site: string, w: Where, today: string, limit: number): Promise<Suggestion[]> {
  const r = await analytics(link, site, { startDate: addDays(today, -92), endDate: addDays(today, -2), dimensions: ["query"], rowLimit: Math.max(250, limit), ...filters(w) });
  return (r.rows ?? []).map((x) => ({ query: x.keys?.[0] ?? "", position: x.position, impressions: Math.round(x.impressions), clicks: Math.round(x.clicks) }))
    .filter((x) => x.query && x.query.length <= 120).sort((a, b) => b.impressions - a.impressions).slice(0, limit);
}

// ---------- the whole website ----------

/** Rows of one report: two pages of 25,000. The rest are searches with a view or two. */
const MOST = 2;
const rowOf = (r: { keys?: string[]; clicks: number; impressions: number; position: number }, i = 0): Row => ({ key: r.keys?.[i] ?? "", clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), position: Math.round(r.position * 10) / 10 });

/** Everything the Overview, Searches and Pages tabs show, in nine reports read side by side. */
export async function readOverview(link: GoogleLink, site: string, w: Where, latest: string, days: number, words: { brand: string[]; brandSuggested: boolean; area: string[]; areaSuggested: boolean }): Promise<Overview> {
  const at = spans(latest, days), oldest = addDays(latest, 1 - HISTORY), brandRx = wordPattern(words.brand);
  const ask = (s: { from: string; to: string }, dimensions: string[], more: Filter[] = []) => all(link, site, { startDate: s.from, endDate: s.to, dimensions, ...filters(w, undefined, more) }, MOST);
  const daily = (operator: string) => ask(at.now, ["date"], [{ dimension: "query", operator, expression: brandRx }]);
  const [byDay, q1, q0, p1, p0, pairs, brandDays, otherDays] = await Promise.all([
    ask({ from: oldest, to: latest }, ["date"]), ask(at.now, ["query"]), ask(at.previous, ["query"]), ask(at.now, ["page"]), ask(at.previous, ["page"]), ask(at.now, ["query", "page"]),
    brandRx ? daily("includingRegex") : [], brandRx ? daily("excludingRegex") : ask(at.now, ["date"], [{ dimension: "query", operator: "includingRegex", expression: "." }]),
  ]);
  const toDay = (r: (typeof byDay)[number]): SiteDay => ({ day: r.keys?.[0] ?? "", clicks: Math.round(r.clicks), impressions: Math.round(r.impressions), position: Math.round(r.position * 100) / 100 });
  const site16 = byDay.map(toDay).filter((d) => d.day).sort((a, b) => a.day.localeCompare(b.day));
  const now = q1.map((r) => rowOf(r)), before = q0.map((r) => rowOf(r)), pages = p1.map((r) => rowOf(r)), pagesBefore = p0.map((r) => rowOf(r));
  const pair: PairRow[] = pairs.map((r) => ({ ...rowOf(r), page: r.keys?.[1] ?? "" })), best = topSearch(pair);
  const periods = compare(site16, latest, days, oldest), brandDay = brandDays.map(toDay), otherDay = otherDays.map(toDay);
  const brand = total(brandDay), other = total(otherDay), whole = periods.now.sum!, bd = new Map(brandDay.map((d) => [d.day, d.clicks])), od = new Map(otherDay.map((d) => [d.day, d.clicks]));
  const isBrand = (q: string) => !!brandRx && new RegExp(brandRx).test(q), notBrand = now.filter((r) => !isBrand(r.key)), curve = clickCurve(notBrand);
  const top = (list: Row[]) => list.toSorted((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10);
  return {
    latest, days, oldest, daily: site16, periods, months: months(site16, latest, oldest),
    brand: {
      words: words.brand, suggested: words.brandSuggested, brand, other,
      hidden: { clicks: Math.max(0, whole.clicks - brand.clicks - other.clicks), impressions: Math.max(0, whole.impressions - brand.impressions - other.impressions) },
      days: Array.from({ length: days }, (_, i) => { const day = addDays(at.now.from, i); return { day, brand: bd.get(day) ?? 0, other: od.get(day) ?? 0 }; }),
      topBrand: top(now.filter((r) => isBrand(r.key))), topOther: top(notBrand),
    },
    local: { ...splitOf(now, before, (q) => isLocal(q, words.area)), words: words.area, suggested: words.areaSuggested },
    movers: { searches: { clicks: movers(now, before, "clicks"), impressions: movers(now, before, "impressions") }, pages: { clicks: movers(pages, pagesBefore, "clicks"), impressions: movers(pages, pagesBefore, "impressions") } },
    almost: almostThere(notBrand, curve), low: lowClicks(notBrand, curve), fresh: freshSearches(now, before), goal: curve.get(3) ?? null,
    pages: pages.toSorted((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 1000).map((r) => ({ ...r, top: best.get(r.key) ?? "" })), pageCount: pages.length,
    rivals: competing(pair), searchCount: now.length,
    cut: [q1, q0, p1, p0, pairs].some((x) => x.length >= PAGE * MOST),
  };
}

/** The searches one page was shown for. */
export async function pageSearches(link: GoogleLink, site: string, w: Where, page: string, from: string, to: string): Promise<Row[]> {
  const r = await analytics(link, site, { startDate: from, endDate: to, dimensions: ["query"], rowLimit: 100, ...filters(w, undefined, [{ dimension: "page", operator: "equals", expression: page }]) });
  return (r.rows ?? []).map((x) => rowOf(x)).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
}
