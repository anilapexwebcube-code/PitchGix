// Reading Google's answers about a profile: its status, its numbers by day, and when a fall is worth an alert.
// Pure functions, tested; the calls and the database are in health.ts.
import type { DailyValue, MerchantState } from "../gbp-api";
import type { GoogleStatus } from "./types";

export function statusFrom(s: MerchantState): GoogleStatus {
  if (s.hasVoiceOfMerchant) return "ok";
  const why = s.complyWithGuidelines?.recommendationReason;
  if (why === "BUSINESS_LOCATION_SUSPENDED") return "suspended";
  if (why === "BUSINESS_LOCATION_DISABLED") return "disabled";
  return "unverified";
}

/** What a refused call says about the profile; null when it says nothing (busy, or the API is not switched on). */
export function statusFromError(status: number, reason: string): GoogleStatus | null {
  if (status === 404) return "missing";
  if (status === 401) return "no_access";
  if (status === 403 && !/SERVICE_DISABLED|SCOPE|RATE|QUOTA|CONSUMER|BILLING/i.test(reason)) return "no_access";
  return null;
}

/**
 * Whether a new answer counts now. A suspension does at once. "Not found" and "no access" also come from a hiccup
 * at Google, so they have to be seen twice in a row before anybody is told.
 */
export function settle(current: GoogleStatus | null, seen: GoogleStatus | null, now: GoogleStatus): { status: GoogleStatus | null; seen: GoogleStatus | null } {
  if (now === current) return { status: current, seen: null };
  if ((now === "missing" || now === "no_access") && seen !== now) return { status: current, seen: now };
  return { status: now, seen: null };
}

export type Day = { day: string; search: number; maps: number; calls: number; website: number; directions: number };

export function dayRows(values: DailyValue[]): Day[] {
  const m = new Map<string, Day>();
  for (const v of values) {
    const d = m.get(v.date) ?? { day: v.date, search: 0, maps: 0, calls: 0, website: 0, directions: 0 };
    m.set(v.date, d);
    if (v.metric.endsWith("_SEARCH")) d.search += v.value;
    else if (v.metric.endsWith("_MAPS")) d.maps += v.value;
    else if (v.metric === "CALL_CLICKS") d.calls += v.value;
    else if (v.metric === "WEBSITE_CLICKS") d.website += v.value;
    else if (v.metric === "BUSINESS_DIRECTION_REQUESTS") d.directions += v.value;
  }
  return [...m.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The last day Google has filled in. It runs a few days late; after a week without anything the days really are empty. */
export function lastFilled(days: Day[], today: string): string {
  const filled = days.filter((d) => d.search + d.maps + d.calls + d.website + d.directions > 0).at(-1)?.day ?? "";
  const oldest = addDays(today, -7);
  return filled > oldest ? filled : oldest;
}

export const DROP = { percent: 30, minWeek: 5, minViews: 50 };
export type Fall = { label: string; from: number; to: number; percent: number };

/** The last 7 filled days against the average week of the 4 weeks before. Small numbers jump about, so they are left out. */
export function falls(days: Day[], today: string): Fall[] {
  const end = lastFilled(days, today), weekStart = addDays(end, -6), baseStart = addDays(end, -34);
  if (!days.length || days[0].day > baseStart) return [];
  const of: [string, (d: Day) => number, number][] = [
    ["Views", (d) => d.search + d.maps, DROP.minViews], ["Calls", (d) => d.calls, DROP.minWeek],
    ["Website clicks", (d) => d.website, DROP.minWeek], ["Direction requests", (d) => d.directions, DROP.minWeek],
  ];
  return of.flatMap(([label, get, least]) => {
    const to = days.filter((d) => d.day >= weekStart && d.day <= end).reduce((a, d) => a + get(d), 0);
    const from = days.filter((d) => d.day >= baseStart && d.day < weekStart).reduce((a, d) => a + get(d), 0) / 4;
    const percent = from > 0 ? Math.round(((from - to) / from) * 100) : 0;
    return from >= least && percent >= DROP.percent ? [{ label, from: Math.round(from), to, percent }] : [];
  });
}
