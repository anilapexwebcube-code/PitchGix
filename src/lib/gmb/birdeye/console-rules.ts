// The Search Console tab: which days to compare, and adding sites up. Pure functions, tested.
import type { GscDay } from "@/lib/site-audit/google";
import { addDays } from "./google-rules";

export const RANGES = [3, 7, 14, 28, 90, 180, 365] as const;
/** Google keeps 16 months. */
export const HISTORY_DAYS = 486;
export type Range = { days: number; /** set for dates the user typed */ from?: string; to?: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const real = (d: string) => DAY.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && addDays(d, 0) === d;
export const span = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** What the address asks for: typed dates when both are right, one of the ranges, or 28 days. */
export function rangeOf(q: { range?: unknown; from?: unknown; to?: unknown }, today: string): Range & { error?: string } {
  const from = typeof q.from === "string" ? q.from : "", to = typeof q.to === "string" ? q.to : "";
  if (from || to) {
    if (!real(from) || !real(to)) return { days: 28, error: "Pick both dates. Showing the last 28 days." };
    if (from > to) return { days: 28, error: "The first date is after the last one. Showing the last 28 days." };
    if (to >= today) return { days: 28, error: "The last date has to be before today. Showing the last 28 days." };
    if (from < addDays(today, -HISTORY_DAYS)) return { days: 28, error: "Google keeps 16 months of numbers. Showing the last 28 days." };
    return { days: span(from, to), from, to };
  }
  return { days: RANGES.find((r) => String(r) === q.range) ?? 28 };
}

/** The first day to ask Google for: both windows and the days it is late, as far back as Google goes. */
export function firstDay(r: Range, today: string): string {
  const want = r.from ? addDays(r.from, -r.days) : addDays(today, -(r.days * 2 + 6));
  const oldest = addDays(today, -HISTORY_DAYS);
  return want > oldest ? want : oldest;
}

export type Total = { clicks: number; impressions: number; /** 0 to 1 */ rate: number; position: number | null };

/** Position is weighted by views: a page shown a thousand times counts for more than one shown once. */
export function addUp(days: Pick<GscDay, "clicks" | "impressions" | "position">[]): Total {
  const clicks = days.reduce((a, d) => a + d.clicks, 0), impressions = days.reduce((a, d) => a + d.impressions, 0);
  return { clicks, impressions, rate: impressions ? clicks / impressions : 0, position: impressions ? Math.round((days.reduce((a, d) => a + d.position * d.impressions, 0) / impressions) * 10) / 10 : null };
}

export type Windowed = { from: string; to: string; now: Total; /** null: Google does not go back that far */ before: Total | null; daily: { day: string; clicks: number; impressions: number }[] };

/** Splits the days into the window and the one before it. Without typed dates it ends on the last day Google has filled in. */
export function windowed(days: GscDay[], r: Range, today: string): Windowed {
  const to = r.to ?? days.at(-1)?.day ?? addDays(today, -3), from = r.from ?? addDays(to, -(r.days - 1));
  const beforeFrom = addDays(from, -r.days), by = new Map(days.map((d) => [d.day, d]));
  return {
    from, to, now: addUp(days.filter((d) => d.day >= from && d.day <= to)),
    before: beforeFrom >= addDays(today, -HISTORY_DAYS) ? addUp(days.filter((d) => d.day >= beforeFrom && d.day < from)) : null,
    // a day Google left out had no views
    daily: Array.from({ length: r.days }, (_, i) => { const day = addDays(from, i), d = by.get(day); return { day, clicks: d?.clicks ?? 0, impressions: d?.impressions ?? 0 }; }),
  };
}
