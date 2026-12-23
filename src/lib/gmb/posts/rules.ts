// Pure rules of the Posts calendar: what a post may say, which days a plan writes for, and whose turn a topic is.
// No server code: the pages use the same checks while typing.
import { DateTime } from "luxon";
import { postProblems, type Problems } from "../reviews/rules";
import { PLAN_WEEKS, TOPICS_MAX, TOPIC_CHARS, WEEKDAYS, type Plan, type Topic } from "./types";

// ---------- the words ----------

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const HANDLE = /(?<![\w.@/])@[a-z0-9_][\w.]{2,29}\b/i;
const SOCIAL = /\b(?:facebook|fb|instagram|tiktok|twitter|x|linkedin|youtube|threads|pinterest|snapchat|t|wa)\.(?:com|me|be)\/\S+/i;
const DOMAIN = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|co|in|io|shop|store|co\.uk|com\.au|ca|us)\b/i;
const DEAL = /\b(?:\d{1,3}\s?% (?:off|discount)|discounts?|coupons?|promo ?codes?|special offers?|limited[- ]time|today only|this week only|while stocks? lasts?|sale ends|buy one)\b/i;
const HOTEL = /\b(?:hotel|motel|resort|guest ?house|hostel|bed (?:and|&) breakfast|b&b|homestay)\b/i;

/** Checks a post before it is saved for a day or goes out. `business`: its name, because hotels have a rule of their own. */
export function checkPost(text: string, business = ""): Problems {
  const base = postProblems(text), s = text.trim();
  if (s.length < 10) return base;
  const blocking = [...base.blocking], warnings = base.warnings.filter((w) => !/^(?:An email|Links in)/.test(w));
  const deal = s.match(DEAL);
  if (EMAIL.test(s)) blocking.push("Take the email address out. Google removes posts with contact details it cannot verify.");
  if (SOCIAL.test(s) || HANDLE.test(s.replace(new RegExp(EMAIL, "g"), ""))) blocking.push("Take the social media name or link out. Google removes posts with contact details it cannot verify.");
  else if (DOMAIN.test(s.replace(new RegExp(EMAIL, "g"), ""))) warnings.push("A web address in the text does not open. Put the link on the button.");
  if (deal && HOTEL.test(business)) blocking.push(`"${deal[0]}": Google does not let hotels post offers or discounts.`);
  else if (deal) warnings.push(`"${deal[0]}" reads like an offer. Google has a separate Offer post with dates; this one shows as an update.`);
  if (/([^\s.\d])\1{4,}/u.test(s) || /([!?])\1{2,}/.test(s)) warnings.push("Repeated letters or marks look like spam to Google.");
  else if ((s.match(/!/g) ?? []).length > 3) warnings.push("That is a lot of exclamation marks.");
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters.length > 30 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.5) warnings.push("Most of it is in capitals. Normal writing is easier to read.");
  return { blocking, warnings, ok: !blocking.length };
}

export const webLink = (v: string): string | null => {
  const s = v.trim();
  if (!s || /\s/.test(s) || s.length > 1500) return null;
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !u.username ? u.toString() : null; } catch { return null; }
};

// ---------- times ----------

/** A day and a clock time where the business is, as a moment; null when it is no real time. */
export function momentOf(day: string, time: string, tz: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = DateTime.fromISO(`${day}T${time}`, { zone: tz });
  return d.isValid ? d.toJSDate() : null;
}
export const dayIn = (at: Date | string, tz: string) => DateTime.fromJSDate(new Date(at)).setZone(tz).toISODate()!;
export const timeIn = (at: Date | string, tz: string) => DateTime.fromJSDate(new Date(at)).setZone(tz).toFormat("HH:mm");
export const showTime = (at: Date | string, tz: string) => DateTime.fromJSDate(new Date(at)).setZone(tz).setLocale("en-US").toFormat("ccc d LLL, h:mm a");
export const showDay = (day: string) => DateTime.fromISO(day).setLocale("en-US").toFormat("ccc d LLL");
export const showMonth = (month: string) => DateTime.fromISO(`${month}-01`).setLocale("en-US").toFormat("LLLL yyyy");
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const addMonths = (month: string, n: number) => DateTime.fromISO(`${month}-01`).plus({ months: n }).toFormat("yyyy-MM");
/** The first and the last moment of a month where the business is. */
export function monthSpan(month: string, tz: string): [Date, Date] {
  const a = DateTime.fromISO(`${month}-01`, { zone: tz });
  return [a.toJSDate(), a.plus({ months: 1 }).toJSDate()];
}
/** The days a month's grid shows, Sunday first, whole weeks. */
export function gridDays(month: string): string[] {
  const first = DateTime.fromISO(`${month}-01`), start = first.minus({ days: first.weekday % 7 }), last = first.endOf("month");
  const cells = Math.ceil((last.diff(start, "days").days) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => start.plus({ days: i }).toISODate()!);
}

// ---------- the plan ----------

export type PlanTimes = Pick<Plan, "days" | "monthly" | "hour" | "timezone">;
export const hourText = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "am" : "pm"}`;
export const planTime = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/** The days a plan posts on in the next weeks, from tomorrow on: a person always has time to look first. */
export function planDays(p: PlanTimes, now = new Date(), weeks = PLAN_WEEKS): string[] {
  const from = DateTime.fromJSDate(now).setZone(p.timezone).startOf("day"), days = [...new Set(p.days)].filter((d) => d >= 1 && d <= 7).sort();
  if (!days.length) return [];
  // once a month needs a longer look ahead to always hold the next post
  const span = p.monthly ? 62 : weeks * 7, out: string[] = [];
  for (let i = 1; i <= span; i++) {
    const d = from.plus({ days: i });
    if (p.monthly ? d.weekday === days[0] && d.day <= 7 : days.includes(d.weekday)) out.push(d.toISODate()!);
  }
  return out;
}

export function planText(p: PlanTimes): string {
  const at = `at ${hourText(p.hour)}`, days = [...new Set(p.days)].sort();
  if (p.monthly) return `The first ${DateTime.fromObject({ weekday: (days[0] ?? 2) as 1 }).setLocale("en-US").toFormat("cccc")} of each month ${at}`;
  return days.length === 7 ? `Every day ${at}` : `${days.map((d) => WEEKDAYS[d - 1]).join(", ")} ${at}`;
}

/** Shares that add up to 100: scaled when some are set, equal when none is. */
export function fairShares(topics: Topic[]): Topic[] {
  if (!topics.length) return [];
  const sum = topics.reduce((a, x) => a + Math.max(0, x.share || 0), 0);
  const raw = topics.map((x) => (sum > 0 ? (Math.max(0, x.share || 0) / sum) * 100 : 100 / topics.length));
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, x) => a + x, 0);
  for (const i of raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1])) { if (left-- <= 0) break; out[i]++; }
  return topics.map((x, i) => ({ ...x, share: out[i] }));
}

/** The topic that is furthest behind its share, given how often each was used. Null when there are no topics. */
export function nextTopic(topics: Topic[], used: string[]): Topic | null {
  const list = fairShares(topics).filter((x) => x.share > 0), pool = list.length ? list : topics;
  if (!pool.length) return null;
  const count = new Map<string, number>();
  for (const u of used) count.set(u, (count.get(u) ?? 0) + 1);
  const total = pool.reduce((a, x) => a + (count.get(x.text) ?? 0), 0) + 1;
  let best = pool[0], most = -Infinity;
  for (const x of pool) { const behind = (x.share / 100) * total - (count.get(x.text) ?? 0); if (behind > most + 1e-9) { best = x; most = behind; } }
  return best;
}

/** Tidies topics from any source: no blanks, no doubles, real links only. */
export function cleanTopics(raw: { text?: unknown; share?: unknown; url?: unknown }[]): Topic[] {
  const seen = new Set<string>(), out: Topic[] = [];
  for (const r of raw) {
    const text = String(r.text ?? "").replace(/[\u0000-\u001f\u007f<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, TOPIC_CHARS), key = text.toLowerCase();
    if (text.length < 2 || seen.has(key)) continue;
    seen.add(key);
    const share = Math.round(Number(r.share));
    out.push({ text, share: share > 0 ? Math.min(100, share) : 0, url: webLink(String(r.url ?? "")) ?? "" });
    if (out.length >= TOPICS_MAX) break;
  }
  return out;
}
/** Rows of a file or pasted lines: the topic, then an optional link. A heading row is left out. */
export function topicsFromRows(rows: unknown[][]): Topic[] {
  const first = String(rows[0]?.[0] ?? "").trim().toLowerCase();
  return cleanTopics((["topic", "topics", "title", "service"].includes(first) ? rows.slice(1) : rows).map((r) => ({ text: r[0], url: r[1] })));
}

/** Weekdays by how many people acted on the profile, busiest first. `values`: a date and a count each. */
export function busiestDays(values: { date: string; n: number }[], want: number): { day: number; n: number }[] {
  const by = Array.from({ length: 7 }, (_, i) => ({ day: i + 1, n: 0 }));
  for (const v of values) by[DateTime.fromISO(v.date).weekday - 1].n += v.n;
  return by.sort((a, b) => b.n - a.n || a.day - b.day).slice(0, want).filter((x) => x.n > 0);
}
