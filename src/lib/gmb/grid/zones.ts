import "server-only";
// The time zones offered for a schedule, made on the server so the page and the browser show the same list.
import { DateTime } from "luxon";
import { isValidTimezone } from "@/lib/schedule";
import type { ScheduleRule } from "./types";

const COMMON = ["Asia/Kolkata", "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "Europe/London", "Asia/Dubai", "Australia/Sydney"];

const usable = (own: string) => (isValidTimezone(own) && own !== "UTC" ? own : "Asia/Kolkata");

/** The workspace's own zone first, then the common ones, then all others. */
export function timeZones(own: string): string[] {
  return [...new Set([usable(own), ...COMMON, ...Intl.supportedValuesOf("timeZone"), "UTC"])];
}

/** Every week, on today's weekday, at 10:00. */
export function defaultRule(own: string): ScheduleRule {
  const timezone = usable(own), now = DateTime.now().setZone(timezone);
  return { frequency: "weekly", weekday: now.weekday, monthday: Math.min(28, now.day), time: "10:00", timezone };
}
