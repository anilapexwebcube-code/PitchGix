// Sending window, sending days and warm-up limits, all in the mailbox's own timezone.
import { DateTime } from "luxon";

export type MailboxSchedule = {
  timezone: string;
  windowStart: string; // "HH:MM"
  windowEnd: string;
  sendDays: number[];  // 1 = Monday ... 7 = Sunday (ISO)
  dailyLimit: number;
  warmupEnabled: boolean;
  warmupStart: number;
  warmupIncrement: number;
  warmupStartedAt: Date | null;
};

const hm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return { hour: Number.isFinite(h) ? h : 0, minute: Number.isFinite(m) ? m : 0 };
};

export const isValidTimezone = (tz: string) => DateTime.now().setZone(tz).isValid;

export function inWindow(s: MailboxSchedule, now = new Date()): boolean {
  const t = DateTime.fromJSDate(now).setZone(s.timezone);
  if (!s.sendDays.includes(t.weekday)) return false;
  const start = t.set({ ...hm(s.windowStart), second: 0, millisecond: 0 });
  const end = t.set({ ...hm(s.windowEnd), second: 0, millisecond: 0 });
  return t >= start && t < end;
}

/** The next moment the window opens (now, if it is open). Null when no sending day is selected. */
export function nextWindowStart(s: MailboxSchedule, now = new Date()): Date | null {
  if (!s.sendDays.length) return null;
  if (inWindow(s, now)) return now;
  const t = DateTime.fromJSDate(now).setZone(s.timezone);
  for (let d = 0; d < 8; d++) {
    const day = t.plus({ days: d });
    if (!s.sendDays.includes(day.weekday)) continue;
    const start = day.set({ ...hm(s.windowStart), second: 0, millisecond: 0 });
    if (start > t) return start.toJSDate();
  }
  return null;
}

/** Start of "today" in the mailbox's timezone - daily limits count from here. */
export const startOfLocalDay = (tz: string, now = new Date()) =>
  DateTime.fromJSDate(now).setZone(tz).startOf("day").toJSDate();

export const startOfNextLocalDay = (tz: string, now = new Date()) =>
  DateTime.fromJSDate(now).setZone(tz).startOf("day").plus({ days: 1 }).toJSDate();

/** Today's limit: during warm-up it grows by `warmupIncrement` per day until it reaches `dailyLimit`. */
export function effectiveDailyLimit(s: MailboxSchedule, now = new Date()): number {
  if (!s.warmupEnabled || !s.warmupStartedAt) return s.dailyLimit;
  const started = DateTime.fromJSDate(s.warmupStartedAt).setZone(s.timezone).startOf("day");
  const today = DateTime.fromJSDate(now).setZone(s.timezone).startOf("day");
  const days = Math.max(0, Math.floor(today.diff(started, "days").days));
  return Math.min(s.dailyLimit, s.warmupStart + s.warmupIncrement * days);
}

export const randomBetween = (min: number, max: number) =>
  Math.round(Math.min(min, max) + Math.random() * Math.abs(max - min));
