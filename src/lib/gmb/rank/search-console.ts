import "server-only";
// Reading keyword positions from Search Console for Rank alerts.
import { analytics, type GoogleLink } from "@/lib/site-audit/google";
import { addDays, type Day, type Device } from "./rules";

const PAGE = 25_000;
type Where = { country: string; device: Device };
const filters = (w: Where, regex?: string) => {
  const f = [
    ...(w.country ? [{ dimension: "country", operator: "equals", expression: w.country }] : []),
    ...(w.device ? [{ dimension: "device", operator: "equals", expression: w.device }] : []),
    ...(regex ? [{ dimension: "query", operator: "includingRegex", expression: regex }] : []),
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

async function all(link: GoogleLink, site: string, body: object) {
  const rows: NonNullable<Awaited<ReturnType<typeof analytics>>["rows"]> = [];
  for (let startRow = 0; startRow < PAGE * 12; startRow += PAGE) {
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
  const r = await analytics(link, site, { startDate: addDays(today, -92), endDate: addDays(today, -2), dimensions: ["query"], rowLimit: 250, ...filters(w) });
  return (r.rows ?? []).map((x) => ({ query: x.keys?.[0] ?? "", position: x.position, impressions: Math.round(x.impressions), clicks: Math.round(x.clicks) }))
    .filter((x) => x.query && x.query.length <= 120).sort((a, b) => b.impressions - a.impressions).slice(0, limit);
}
