// Rank alerts: what counts as a change. Pure functions, safe in the browser, tested in rules.test.ts.
//
// A keyword's days are replayed from the oldest to the newest. A change becomes an alert on the day it has held for
// two reported days, so one odd day never does. The replay gives the same events every time, so nothing is told
// twice and nothing is lost when a check is missed: the caller keeps only the events after the last day it handled.

export const RULES = [
  { id: "cross", label: "Crossed the top 3, 10 or 20", about: "Entered or dropped out of the top 3, top 10 or top 20." },
  { id: "move", label: "Moved by a number of places", about: "Up or down by the number of places you pick, compared with 7 days before." },
  { id: "wrongPage", label: "Wrong page", about: "Google shows a page other than the target page you set for the keyword." },
  { id: "split", label: "Split between pages", about: "Two or more of your pages shared the keyword in the last 7 days." },
  { id: "vanished", label: "Vanished", about: "The keyword had a position on most days and now has none for two days. Also tells you when it is back." },
  { id: "fresh", label: "New position", about: "The keyword has a position for the first time." },
] as const;
export type RuleId = (typeof RULES)[number]["id"];
export type RuleSet = Record<RuleId, boolean>;
/** Where the owner is told. Slack channels pick their own websites (rank_slack). */
export type Channels = { inApp: boolean; email: boolean };
export const ALL_RULES: RuleSet = { cross: true, move: true, wrongPage: true, split: true, vanished: true, fresh: true };
export const MOVES = [1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50, 100] as const;

export const COUNTRIES: [code: string, name: string][] = [
  ["", "Every country"], ["ind", "India"], ["usa", "United States"], ["gbr", "United Kingdom"], ["aus", "Australia"], ["can", "Canada"],
  ["nzl", "New Zealand"], ["irl", "Ireland"], ["are", "United Arab Emirates"], ["sgp", "Singapore"], ["zaf", "South Africa"],
];
export const countryName = (code: string) => COUNTRIES.find(([c]) => c === code)?.[1] ?? code.toUpperCase();
const BY_REGION: Record<string, string> = { IN: "ind", US: "usa", GB: "gbr", AU: "aus", CA: "can", NZ: "nzl", IE: "irl", AE: "are", SG: "sgp", ZA: "zaf" };
/** "en-IN" gives India. A language without a country gives every country. */
export const countryOf = (locale: string) => BY_REGION[locale.split(/[-_]/).at(-1)?.toUpperCase() ?? ""] ?? "";

/** Inside a sentence: "in the United States". */
export const inCountry = (code: string) => (["usa", "gbr", "are"].includes(code) ? `the ${countryName(code)}` : countryName(code));

export const DEVICES = [["", "All devices"], ["MOBILE", "Mobile"], ["DESKTOP", "Desktop"]] as const;
export type Device = (typeof DEVICES)[number][0];

/** Google's name for a property, as people write it. */
export const siteName = (property: string) => property.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

/** Keywords as Google stores searches: small letters, single spaces. Doubles and empty lines go. */
export function cleanKeywords(raw: readonly string[]): string[] {
  return [...new Set(raw.map((k) => k.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()).filter((k) => k && k.length <= 120))];
}
export const MOST_KEYWORDS = 1000;

export const MOST_TAGS = 10;
export const TAG_LENGTH = 30;
/** Tags as they are kept: single spaces, no doubles (large and small letters are the same). */
export function cleanTags(raw: readonly unknown[]): string[] {
  const out = new Map<string, string>();
  for (const x of raw) { const v = String(x ?? "").replace(/\s+/g, " ").trim().slice(0, TAG_LENGTH); if (v && !out.has(v.toLowerCase())) out.set(v.toLowerCase(), v); }
  return [...out.values()];
}
/** Tags after adding and taking away, for one row of a bulk change. */
export function retag(now: readonly string[], add: readonly string[], drop: readonly string[]): string[] {
  const off = new Set(drop.map((x) => x.toLowerCase()));
  return cleanTags([...now.filter((x) => !off.has(x.toLowerCase())), ...add]).slice(0, MOST_TAGS);
}

export type PageShare = { page: string; impressions: number };
export type Day = { day: string; position: number; clicks: number; impressions: number; /** most views first */ pages: PageShare[] };

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** Google gives an average ("9.6"); a place on the page is a whole number. */
export const place = (position: number) => Math.max(1, Math.round(position));
export const shown = (position: number | null | undefined) => (position == null ? "–" : String(Math.round(position * 10) / 10));

/** The same page written in two ways: http or https, www, a last slash and #parts do not count. */
export function samePage(a: string, b: string): boolean {
  const n = (u: string) => u.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/#.*$/, "").replace(/\/(?=$|\?)/, "");
  const [x, y] = [n(a), n(b)];
  const host = (u: string) => u.replace(/^[^/?]*/, (h) => h.toLowerCase());
  return host(x) === host(y);
}

/** Pages that each took at least a fifth of the views; two or more means the keyword is split. Few views say nothing. */
export function sharing(days: Day[]): PageShare[] {
  const sum = new Map<string, number>();
  for (const d of days) for (const p of d.pages) sum.set(p.page, (sum.get(p.page) ?? 0) + p.impressions);
  const total = [...sum.values()].reduce((a, b) => a + b, 0);
  const big = [...sum].filter(([, n]) => n >= total / 5).map(([page, impressions]) => ({ page, impressions })).sort((a, b) => b.impressions - a.impressions);
  return total >= THIN && big.length > 1 ? big : [];
}
/** Under this many views a position can swing without a reason. */
export const THIN = 10;

export type RankEvent = { rule: RuleId; day: string; /** better, worse, or neither */ up: boolean | null; from: number | null; to: number | null; page: string; text: string };

const BANDS = [3, 10, 20] as const;
/** The last two reported days count as "held" when they are this close. */
const CLOSE = 3;

/**
 * Every event in a keyword's history up to `latest`, the last day Google has published for the website.
 * `seenBefore`: Google showed the keyword on days older than the ones given.
 */
export function replay(rows: Day[], o: { latest: string; target?: string; threshold: number; rules: RuleSet; seenBefore?: boolean }): RankEvent[] {
  const days = rows.filter((d) => d.day <= o.latest).sort((a, b) => a.day.localeCompare(b.day));
  if (!days.length) return [];
  const by = new Map(days.map((d) => [d.day, d]));
  const out: RankEvent[] = [];
  const add = (rule: RuleId, day: string, up: boolean | null, from: number | null, to: Day | null, text: string, page = to?.pages[0]?.page ?? "") =>
    out.push({ rule, day, up, from, to: to?.position ?? null, page, text });

  const inside: Partial<Record<number, boolean>> = {};
  let i = -1, goneOn = "", wrong = false, splitOn = false, splitSeen = "", moved: { day: string; position: number } | null = null;
  /** What a day is compared with: the last move told in these 7 days, else the position 7 days before (up to 10 when that day is missing). */
  const baseOf = (day: string): number | undefined => (moved && moved.day > addDays(day, -7) ? moved.position : days.findLast((x) => x.day <= addDays(day, -7) && x.day >= addDays(day, -10))?.position);
  const week = (day: string) => Array.from({ length: 7 }, (_, k) => by.get(addDays(day, -k))).filter((d): d is Day => !!d);

  for (let day = days[0].day; day <= o.latest; day = addDays(day, 1)) {
    const d = by.get(day);
    if (!d) {
      if (goneOn || by.has(addDays(day, -1))) continue;
      const seen = Array.from({ length: 7 }, (_, k) => by.has(addDays(day, -k - 2))).filter(Boolean).length;
      if (seen >= 4) { goneOn = day; add("vanished", day, false, days[i]?.position ?? null, null, "Vanished: Google has not shown it for two days", days[i]?.pages[0]?.page ?? ""); }
      continue;
    }
    i++;
    const prev = i ? days[i - 1] : null;
    if (!prev) continue;
    const isNew = i === 1 && !o.seenBefore;
    if (isNew) add("fresh", day, true, null, d, `Has a position for the first time: ${shown(d.position)}`);

    if (goneOn && prev.day > goneOn) { goneOn = ""; add("vanished", day, true, null, d, `Back on Google at position ${shown(d.position)}`); }

    const held = daysBetween(prev.day, day) <= CLOSE;
    if (held) {
      const entered: number[] = [], left: number[] = [];
      for (const n of BANDS) {
        const now = place(d.position) <= n;
        if (now !== place(prev.position) <= n) continue;
        if (inside[n] !== undefined && inside[n] !== now) (now ? entered : left).push(n);
        inside[n] = now;
      }
      const n = left.length ? Math.max(...left) : entered.length ? Math.min(...entered) : 0;
      if (n) {
        const up = !left.length;
        // the last position on the other side of the line, not an odd day in between
        const before = days.slice(0, i - 1).findLast((x) => (place(x.position) <= n) !== up)?.position ?? null;
        add("cross", day, up, before, d, up ? `Entered the top ${n}` : `Dropped out of the top ${n}`);
      }

      // each of the two days against its own day a week before: one odd day a week ago is not a move either
      const then = baseOf(day), a = then === undefined ? 0 : place(then) - place(d.position);
      const thenPrev = baseOf(prev.day), b = thenPrev === undefined ? 0 : place(thenPrev) - place(prev.position);
      if (then !== undefined && Math.sign(a) === Math.sign(b) && Math.min(Math.abs(a), Math.abs(b)) >= o.threshold) {
        moved = { day, position: d.position };
        add("move", day, a > 0, then, d, `Moved ${a > 0 ? "up" : "down"} ${Math.abs(a)} ${Math.abs(a) === 1 ? "place" : "places"}`);
      }
    }

    const page = d.pages[0]?.page, before = prev.pages[0]?.page;
    if (o.target && page && before) {
      const now = !samePage(page, o.target), then = !samePage(before, o.target);
      if (now === then) {
        if (now && !wrong) add("wrongPage", day, false, prev.position, d, "Google shows another page than your target page");
        wrong = now;
      }
    }

    const shared = sharing(week(day));
    if (shared.length) {
      if (!splitOn && sharing(week(addDays(day, -1))).length) {
        splitOn = true;
        // a split that comes and goes within a week is the same split
        if (!splitSeen || daysBetween(splitSeen, day) > 7) add("split", day, false, prev.position, d, `Split between ${shared.length} of your pages`);
      }
      if (splitOn) splitSeen = day;
    } else splitOn = false;
  }

  // one keyword, one thing: a crossing or a first position already says that it moved
  const on = out.filter((e) => o.rules[e.rule]);
  return on.filter((e) => e.rule !== "move" && e.rule !== "cross" || !on.some((x) => x !== e && x.day === e.day && (x.rule === "fresh" || (x.rule === "cross" && e.rule === "move") || (x.rule === "vanished" && x.up))));
}

// ---------- the table ----------

export type Move = { by: number; /** built on a day with few views */ thin: boolean } | null;
export type Line = {
  position: number | null; /** the day of that position */ day: string; page: string;
  d1: Move; d3: Move; d7: Move; d30: Move;
  impressions: number; clicks: number; trend: (number | null)[]; split: number;
  /** the position it had a week earlier */ before: number | null;
};
/** A keyword's row. A change is only given when Google reported the keyword on both days. */
export function lineOf(rows: Day[], latest: string): Line {
  const by = new Map(rows.map((d) => [d.day, d]));
  const recent = rows.filter((d) => d.day > addDays(latest, -28) && d.day <= latest).sort((a, b) => a.day.localeCompare(b.day));
  const now = recent.at(-1);
  const change = (n: number): Move => {
    const was = now && by.get(addDays(now.day, -n));
    return now && was ? { by: place(was.position) - place(now.position), thin: Math.min(now.impressions, was.impressions) < THIN } : null;
  };
  return {
    position: now ? Math.round(now.position * 10) / 10 : null, day: now?.day ?? "", page: now?.pages[0]?.page ?? "",
    d1: change(1), d3: change(3), d7: change(7), d30: change(30),
    impressions: recent.reduce((a, d) => a + d.impressions, 0), clicks: recent.reduce((a, d) => a + d.clicks, 0),
    trend: Array.from({ length: 28 }, (_, k) => by.get(addDays(latest, k - 27))?.position ?? null),
    split: sharing(rows.filter((d) => d.day > addDays(latest, -7) && d.day <= latest)).length,
    before: rows.filter((d) => d.day > addDays(latest, -35) && d.day <= addDays(latest, -7)).sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.position ?? null,
  };
}

export const GROUPS = [
  { key: "top3", label: "1 to 3", to: 3 }, { key: "top10", label: "4 to 10", to: 10 }, { key: "top20", label: "11 to 20", to: 20 },
  { key: "top50", label: "21 to 50", to: 50 }, { key: "top100", label: "51 to 100", to: 100 }, { key: "rest", label: "Over 100", to: Infinity },
] as const;
/** The group of a position, 0 to 5. */
export const groupOf = (position: number) => GROUPS.findIndex((g) => place(position) <= g.to);
export type BandDay = { day: string; /** one number for each group */ counts: number[]; none: number };
/** Fills the days up to the last one: a day without a row had no keyword with a position. */
export function bandDays(by: Map<string, number[]>, keywords: number, latest: string, days: number): BandDay[] {
  return Array.from({ length: days }, (_, k) => {
    const day = addDays(latest, k - days + 1), counts = by.get(day) ?? GROUPS.map(() => 0);
    return { day, counts, none: Math.max(0, keywords - counts.reduce((a, b) => a + b, 0)) };
  });
}

export type Counts = { top3: number; top10: number; top20: number; top100: number };
export const countUp = (positions: (number | null | undefined)[]): Counts => {
  const p = positions.filter((x): x is number => x != null).map(place), n = (to: number) => p.filter((x) => x <= to).length;
  return { top3: n(3), top10: n(10), top20: n(20), top100: n(100) };
};
/** The plain average of the keywords that have a position. */
export const average = (positions: (number | null | undefined)[]): number | null => {
  const p = positions.filter((x): x is number => x != null);
  return p.length ? Math.round((p.reduce((a, b) => a + b, 0) / p.length) * 10) / 10 : null;
};
export type Moved = { up: number; same: number; down: number; none: number };
/** How the keywords moved in 7 days. "none": Google did not report both days. */
export function moved(lines: Pick<Line, "d7">[]): Moved {
  const out: Moved = { up: 0, same: 0, down: 0, none: 0 };
  for (const l of lines) out[!l.d7 ? "none" : l.d7.by > 0 ? "up" : l.d7.by < 0 ? "down" : "same"]++;
  return out;
}

// ---------- map scans ----------

export const MAP_RULES = [
  { id: "voiceDrop", label: "Map visibility drops", about: "The share of local voice of a scheduled scan, against the scan before it.", before: "When it falls by", after: "percent or more", min: 1, max: 90, usual: 15 },
  { id: "top3Rise", label: "The top 3 share rises", about: "The share of points where the business ranks 1, 2 or 3, against the scan before it.", before: "When it rises by", after: "percentage points or more", min: 1, max: 90, usual: 15 },
  { id: "rankWorse", label: "The average rank gets worse", about: "Across every scanned point. A point where the business is not in the top 20 counts as 21.", before: "When it is worse by", after: "places or more", min: 1, max: 20, usual: 2 },
] as const;
export type MapRuleId = (typeof MAP_RULES)[number]["id"];
export type MapRules = Record<MapRuleId, { on: boolean; by: number }> & { inApp: boolean; email: boolean };
export const NO_MAP_RULES: MapRules = { voiceDrop: { on: false, by: 15 }, top3Rise: { on: false, by: 15 }, rankWorse: { on: false, by: 2 }, inApp: true, email: false };

type MapStats = { voice: number; top3Pct: number; avg: number | null };
const r1 = (n: number) => Math.round(n * 10) / 10;
export type MapEvent = { rule: MapRuleId; up: boolean; from: number; to: number; text: string };
export function mapEvents(before: MapStats, now: MapStats, rules: MapRules): MapEvent[] {
  const out: MapEvent[] = [];
  if (rules.voiceDrop.on && before.voice > 0) {
    const pct = ((before.voice - now.voice) / before.voice) * 100;
    if (pct >= rules.voiceDrop.by) out.push({ rule: "voiceDrop", up: false, from: before.voice, to: now.voice, text: `Map visibility fell ${Math.round(pct)}%, from ${before.voice}% to ${now.voice}%` });
  }
  if (rules.top3Rise.on && now.top3Pct - before.top3Pct >= rules.top3Rise.by) out.push({ rule: "top3Rise", up: true, from: before.top3Pct, to: now.top3Pct, text: `In the top 3 on ${now.top3Pct}% of the map, up from ${before.top3Pct}%` });
  if (rules.rankWorse.on && before.avg != null && now.avg != null && r1(now.avg - before.avg) >= rules.rankWorse.by) out.push({ rule: "rankWorse", up: false, from: before.avg, to: now.avg, text: `Average rank got worse, from ${before.avg} to ${now.avg}` });
  return out;
}

const LABELS: Record<string, string> = Object.fromEntries([...RULES, ...MAP_RULES].map((r) => [r.id, r.label]));
export const ruleLabel = (id: string) => LABELS[id] ?? "";
