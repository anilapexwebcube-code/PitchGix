// When a scheduled scan runs next. Client-safe.
import { DateTime } from "luxon";
import type { Frequency, ScheduleRule } from "./types";

export const FREQUENCY_LABEL: Record<Frequency, string> = { daily: "Daily", weekly: "Weekly", biweekly: "2 weeks", monthly: "Monthly" };
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The first run after `after`; `last` is the previous planned run, which keeps "every 2 weeks" in step. */
export function nextRun(r: ScheduleRule, after: Date, last?: Date | null): Date {
  const now = DateTime.fromJSDate(after).setZone(r.timezone);
  const [hour, minute] = r.time.split(":").map(Number);
  const at = (d: DateTime) => d.set({ hour, minute, second: 0, millisecond: 0 });
  if (r.frequency === "biweekly" && last) {
    let d: DateTime = DateTime.fromJSDate(last).setZone(r.timezone);
    while (d <= now) d = at(d.plus({ weeks: 2 }));
    return d.toJSDate();
  }
  if (r.frequency === "daily") { const d = at(now); return (d > now ? d : at(now.plus({ days: 1 }))).toJSDate(); }
  if (r.frequency === "monthly") {
    const d = at(now.set({ day: r.monthday }));
    return (d > now ? d : at(now.plus({ months: 1 }).set({ day: r.monthday }))).toJSDate();
  }
  const d = at(now.plus({ days: (r.weekday - now.weekday + 7) % 7 }));
  return (d > now ? d : at(d.plus({ weeks: 1 }))).toJSDate();
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Every Thu at 09:00, Asia/Kolkata" */
export function describe(r: ScheduleRule): string {
  const when = r.frequency === "daily" ? "Every day" : r.frequency === "weekly" ? `Every ${WEEKDAYS[r.weekday - 1]}`
    : r.frequency === "biweekly" ? `Every second ${WEEKDAYS[r.weekday - 1]}` : `The ${ordinal(r.monthday)} of every month`;
  return `${when} at ${r.time}, ${r.timezone.replace(/_/g, " ")}`;
}
