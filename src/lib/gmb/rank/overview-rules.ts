// The whole website in Search Console, not only the followed keywords: periods, brand and local searches, winners
// and losers, chances and pages that compete. Pure functions, safe in the browser, tested in overview-rules.test.ts.
import { addDays, place } from "./rules";

export const PERIODS = [7, 28, 90] as const;
/** Google keeps 16 months. */
export const HISTORY = 486;

export type Sum = { clicks: number; impressions: number; /** 0 to 1 */ ctr: number; /** null: no views */ position: number | null };
export type SiteDay = { day: string; clicks: number; impressions: number; position: number };
export type Row = { key: string; clicks: number; impressions: number; position: number };
export type Span = { from: string; to: string };

/** Position is weighted by views: a day with a thousand views counts for more than a day with one. */
export function total(days: Pick<SiteDay, "clicks" | "impressions" | "position">[]): Sum {
  let clicks = 0, impressions = 0, weight = 0;
  for (const d of days) { clicks += d.clicks; impressions += d.impressions; weight += d.position * d.impressions; }
  return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions ? Math.round((weight / impressions) * 10) / 10 : null };
}

/** The same day some months earlier; the last day of a shorter month when it has no such day. */
export function monthsBack(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number), last = new Date(Date.UTC(y, m - n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - n, Math.min(d, last))).toISOString().slice(0, 10);
}

export const AGAINST = [["previous", "Period before"], ["month", "Last month"], ["year", "Last year"]] as const;
export type Against = (typeof AGAINST)[number][0];
/** The period and the three it is compared with, all of the same length. */
export function spans(latest: string, days: number): Record<"now" | Against, Span> {
  const ending = (to: string): Span => ({ from: addDays(to, 1 - days), to });
  return { now: ending(latest), previous: ending(addDays(latest, -days)), month: ending(monthsBack(latest, 1)), year: ending(monthsBack(latest, 12)) };
}
export type Compared = Span & { sum: Sum | null; /** some of its days are older than what Google keeps */ part: boolean };
export function compare(all: SiteDay[], latest: string, days: number, oldest: string): Record<"now" | Against, Compared> {
  const at = spans(latest, days);
  const of = (s: Span): Compared => ({ ...s, part: s.from < oldest && s.to >= oldest, sum: s.to < oldest ? null : total(all.filter((d) => d.day >= s.from && d.day <= s.to)) });
  return { now: of(at.now), previous: of(at.previous), month: of(at.month), year: of(at.year) };
}

export type MonthRow = { month: string; now: Sum; /** the same month a year before; null: older than Google keeps */ before: Sum | null; part: boolean; beforePart: boolean };
/** The last 12 months, the newest one last, each with the same month a year before. */
export function months(all: SiteDay[], latest: string, oldest: string): MonthRow[] {
  const by = Map.groupBy(all, (d) => d.day.slice(0, 7)), end = latest.slice(0, 7), lastOf = (m: string) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n, 0)).toISOString().slice(0, 10); };
  const old = (m: string) => `${m}-01` < oldest;
  return Array.from({ length: 12 }, (_, i) => {
    const month = monthsBack(`${end}-01`, 11 - i).slice(0, 7), ago = monthsBack(`${month}-01`, 12).slice(0, 7);
    return { month, now: total(by.get(month) ?? []), before: lastOf(ago) < oldest ? null : total(by.get(ago) ?? []), part: old(month) || (month === end && latest < lastOf(month)), beforePart: old(ago) };
  });
}

// ---------- brand and local words ----------

const squash = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\p{M}]+/gu, "");
/** Words that say what a business does, not what it is called: alone they would turn half the searches into brand searches. */
const COMMON = new Set("dental dentist dentists clinic clinics hospital hospitals doctor doctors care centre center services service solutions group company agency studio restaurant restaurants hotel hotels salon cafe store shop shops plumbing plumber plumbers electric electrical cleaning repair repairs legal lawyer lawyers advocate associates school academy institute college fitness yoga beauty health medical pharmacy travel travels tours interiors interior design designs digital marketing media tech technologies technology software consulting consultants private limited best india indian city local near home homes house auto motors garage real estate properties property the and for with your".split(" "));

export const MOST_WORDS = 20, WORD_LENGTH = 40;
/** Words as the person typed them: at least `min` letters, no doubles. */
export function cleanWords(raw: readonly unknown[], min = 4): string[] {
  const out = new Map<string, string>();
  for (const x of raw) { const w = String(x ?? "").toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, WORD_LENGTH), k = squash(w); if (k.length >= min && !out.has(k)) out.set(k, w); }
  return [...out.values()].slice(0, MOST_WORDS);
}

/** Brand words from the website's address and the names of the business. */
export function brandWordsOf(site: string, names: readonly string[]): string[] {
  const host = site.split("/")[0].split("."), label = host.length > 2 && /^(co|com|org|net|gov|ac)$/.test(host.at(-2)!) ? host.at(-3)! : host.at(-2) ?? host[0];
  const out: string[] = [];
  for (const n of [label, ...names]) {
    const words = n.toLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
    // the name up to the first separator: "Bright Smile Dental | Best dentist in Hyderabad"
    const lead = n.toLowerCase().normalize("NFKC").split(/[|,:(\u2013\u2014]| - /)[0].split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
    const own = (lead.length ? lead : words).slice(0, 4), keep = [...own];
    while (keep.length > 1 && COMMON.has(keep.at(-1)!)) keep.pop();
    // "ABC Plumbing": three letters alone are in too many other words
    const w = (squash(keep.join("")).length >= 4 ? keep : own).join(" ");
    if (squash(w).length >= 4 && !(keep.length === 1 && COMMON.has(keep[0]))) out.push(w);
  }
  return cleanWords(out);
}
/** City and area words from the business's city and address. */
export function areaWordsOf(places: readonly string[]): string[] {
  return cleanWords(places.flatMap((p) => p.split(",")).map((p) => p.replace(/\d+/g, " ").replace(/\s+/g, " ").trim()).filter((p) => p.split(" ").length <= 3 && !/\b(road|rd|street|st|floor|shop|no|near|opp|opposite|plot|building|complex|india|state)\b/i.test(p)), 3).slice(0, 8);
}

/** Does the search have one of the words, with or without the spaces? */
export function hasWord(query: string, words: readonly string[]): boolean {
  const q = squash(query);
  return words.some((w) => q.includes(squash(w)));
}
/** The same test as a pattern for Google; "" without words. Google writes searches in small letters. */
export function wordPattern(words: readonly string[]): string {
  return words.map((w) => [...squash(w)].join("[^a-z0-9]?")).filter(Boolean).join("|");
}
const NEAR = /\b(near me|nearby|near by|nearest|around me|close to me|closest|open now|in my area)\b/;
export const isLocal = (query: string, areas: readonly string[]) => NEAR.test(query) || hasWord(query, areas);

export type Split = { now: Sum; before: Sum; searches: number; top: Row[] };
/** Adds up the searches that pass, in both periods. */
export function splitOf(now: Row[], before: Row[], pass: (query: string) => boolean): Split {
  const mine = now.filter((r) => pass(r.key));
  return { now: total(mine), before: total(before.filter((r) => pass(r.key))), searches: mine.length, top: mine.toSorted((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10) };
}

// ---------- winners, losers and chances ----------

export type Mover = { key: string; before: number; now: number };
export type Movers = { up: Mover[]; down: Mover[] };
/** The ten biggest gains and drops against the period before. A search with 0 before is new. */
export function movers(now: Row[], before: Row[], by: "clicks" | "impressions", most = 10): Movers {
  const was = new Map(before.map((r) => [r.key, r[by]])), all: Mover[] = now.map((r) => ({ key: r.key, now: r[by], before: was.get(r.key) ?? 0 }));
  const seen = new Set(now.map((r) => r.key));
  for (const r of before) if (!seen.has(r.key)) all.push({ key: r.key, now: 0, before: r[by] });
  const d = (m: Mover) => m.now - m.before, order = (sign: number) => all.filter((m) => sign * d(m) > 0).sort((a, b) => sign * (d(b) - d(a)) || a.key.localeCompare(b.key)).slice(0, most);
  return { up: order(1), down: order(-1) };
}

/**
 * How often people click this website at each place, from its own searches: place (1 to 20) to click rate.
 * A place counts only with 5 searches and 300 views, and never above the place before it.
 */
export function clickCurve(rows: Row[]): Map<number, number> {
  const out = new Map<number, number>();
  let last = 1;
  for (let p = 1; p <= 20; p++) {
    const at = rows.filter((r) => place(r.position) === p), sum = total(at);
    if (at.length < 5 || sum.impressions < 300) continue;
    last = Math.min(last, sum.ctr);
    out.set(p, last);
  }
  return out;
}

export type Chance = Row & { /** clicks more in the same period; null: too little to say */ gain: number | null };
/** Searches at places 4 to 20 with many views: a few places up bring them where people click. Gain = clicks at place 3. */
export function almostThere(rows: Row[], curve: Map<number, number>, most = 25): Chance[] {
  const goal = curve.get(3) ?? null;
  return rows.filter((r) => place(r.position) >= 4 && place(r.position) <= 20 && r.impressions >= 50)
    .map((r) => ({ ...r, gain: goal == null ? null : Math.max(0, Math.round(r.impressions * goal - r.clicks)) }))
    .sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0) || b.impressions - a.impressions).slice(0, most);
}
export type LowClick = Row & { usual: number; gain: number };
/** On the first page, but clicked less than half as often as this website's other searches at the same place. */
export function lowClicks(rows: Row[], curve: Map<number, number>, most = 25): LowClick[] {
  return rows.flatMap((r) => {
    const p = place(r.position), usual = curve.get(p);
    if (p > 10 || !usual || r.impressions < 100) return [];
    const gain = Math.round(r.impressions * usual - r.clicks);
    return r.clicks / r.impressions < usual / 2 && gain >= 3 ? [{ ...r, usual, gain }] : [];
  }).sort((a, b) => b.gain - a.gain).slice(0, most);
}
/** Searches Google did not show the website for in the period before. */
export function freshSearches(now: Row[], before: Row[], most = 25): Row[] {
  const old = new Set(before.map((r) => r.key));
  return now.filter((r) => !old.has(r.key) && r.impressions >= 5).sort((a, b) => b.impressions - a.impressions || a.position - b.position).slice(0, most);
}

export type PageRow = Row & { /** its search with the most clicks */ top: string };
export type Rival = { query: string; clicks: number; impressions: number; pages: { page: string; impressions: number; clicks: number; position: number; /** 0 to 1 */ share: number }[] };
export type PairRow = Row & { page: string };
/** Searches where two or more pages each took at least a tenth of the views. Under 10 views says nothing. */
export function competing(pairs: PairRow[], most = 100): Rival[] {
  const out: Rival[] = [];
  for (const [query, rows] of Map.groupBy(pairs, (r) => r.key)) {
    const impressions = rows.reduce((a, r) => a + r.impressions, 0);
    if (rows.length < 2 || impressions < 10) continue;
    const pages = rows.map((r) => ({ page: r.page, impressions: r.impressions, clicks: r.clicks, position: r.position, share: r.impressions / impressions })).filter((p) => p.share >= 0.1).sort((a, b) => b.impressions - a.impressions);
    if (pages.length > 1) out.push({ query, impressions, clicks: rows.reduce((a, r) => a + r.clicks, 0), pages });
  }
  return out.sort((a, b) => b.impressions - a.impressions).slice(0, most);
}
/** The search with the most clicks (then views) of each page. */
export function topSearch(pairs: PairRow[]): Map<string, string> {
  const best = new Map<string, PairRow>();
  for (const r of pairs) { const b = best.get(r.page); if (!b || r.clicks > b.clicks || (r.clicks === b.clicks && r.impressions > b.impressions)) best.set(r.page, r); }
  return new Map([...best].map(([page, r]) => [page, r.key]));
}

export type BrandDay = { day: string; brand: number; other: number };
export type Brand = {
  words: string[]; /** the words were not picked by the user */ suggested: boolean;
  brand: Sum; other: Sum; /** searches Google keeps private, so nobody can tell what they were */ hidden: { clicks: number; impressions: number };
  days: BrandDay[]; topBrand: Row[]; topOther: Row[];
};
export type Overview = {
  latest: string; days: number; oldest: string;
  daily: SiteDay[]; periods: Record<"now" | Against, Compared>; months: MonthRow[];
  brand: Brand; local: Split & { words: string[]; suggested: boolean };
  movers: Record<"searches" | "pages", Record<"clicks" | "impressions", Movers>>;
  almost: Chance[]; low: LowClick[]; fresh: Row[]; /** the click rate at place 3, for the text beside the gains */ goal: number | null;
  pages: PageRow[]; pageCount: number; rivals: Rival[]; searchCount: number;
  /** Google had more rows than we read */
  cut: boolean;
};

export const change = (now: number, before: number): number | null => (before ? Math.round(((now - before) / before) * 1000) / 10 : null);
