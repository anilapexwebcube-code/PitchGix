// Pure rules of Get reviews: when an email goes out, what a customer row must hold, which review likely came from
// which customer, and what a request may say. No server code: the pages use the same checks while typing.
import { DateTime } from "luxon";
import { isEmail } from "@/lib/import-map";
import type { Problems } from "../reviews/rules";
import { LAST_HOUR, MATCH_DAYS, SEND_HOUR, type CustomerInput, type FileRow } from "./types";

// ---------- times ----------

export const isZone = (tz: string) => !!tz && tz.length < 60 && DateTime.now().setZone(tz).isValid;
const morning = (d: DateTime) => d.set({ hour: SEND_HOUR, minute: 0, second: 0, millisecond: 0 });
export const todayIn = (tz: string, now = new Date()) => DateTime.fromJSDate(now).setZone(tz).toISODate()!;

/** The first 10am at or after `from`. */
export function nextMorning(from: Date, tz: string): Date {
  const t = DateTime.fromJSDate(from).setZone(tz), m = morning(t);
  return (m >= t ? m : morning(t.plus({ days: 1 }))).toJSDate();
}
/** 10am, `waitDays` after the job; for an old job the next 10am after the customer was ready. */
export function firstEmailAt(jobDate: string, waitDays: number, tz: string, ready = new Date()): Date {
  const planned = morning(DateTime.fromISO(jobDate, { zone: tz }).plus({ days: waitDays })).toJSDate();
  const soonest = nextMorning(ready, tz);
  return planned > soonest ? planned : soonest;
}
export const reminderAt = (askedAt: Date, days: number, tz: string) => morning(DateTime.fromJSDate(askedAt).setZone(tz).plus({ days })).toJSDate();
/** Automatic emails only go out during the day where the customer is. */
export function inSendHours(tz: string, now = new Date()): boolean {
  const h = DateTime.fromJSDate(now).setZone(tz).hour;
  return h >= SEND_HOUR && h < LAST_HOUR;
}

// ---------- customers ----------

const tidy = (v: unknown, max: number) => (v == null ? "" : String(v)).replace(/[\u0000-\u001f\u007f<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export type DateOrder = "dmy" | "mdy";
const SLASH = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/;
/** Whether 03/04/2026 means 3 April or March 4: decided by the other dates in the file, else by the time zone. */
export function dateOrder(values: string[], tz: string): DateOrder {
  for (const v of values) {
    const m = v.trim().split(/[T ]\d{1,2}:/)[0].trim().match(SLASH);
    if (m && Number(m[1]) > 12) return "dmy";
    if (m && Number(m[2]) > 12) return "mdy";
  }
  return /^(US\/|America\/(New_York|Chicago|Denver|Phoenix|Los_Angeles|Anchorage|Detroit|Boise|Indiana|Kentucky|North_Dakota)|Pacific\/Honolulu)/.test(tz) ? "mdy" : "dmy";
}
/** A date as people write it, as YYYY-MM-DD; null when it is none. */
export function parseDay(raw: string, order: DateOrder, tz: string): string | null {
  const v = raw.trim();
  const ok = (d: DateTime) => (d.isValid && d.year > 1999 && d.year < 2100 ? d.toISODate() : null);
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(v)) return ok(DateTime.fromFormat(v, "yyyy-M-d"));
  // a moment with a clock time: the day it was where the business is
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:/.test(v)) return ok(DateTime.fromISO(v.replace(" ", "T"), { zone: tz }));
  const m = v.split(/[T ]\d{1,2}:/)[0].trim().match(SLASH);
  if (m) {
    const [d, mo] = order === "dmy" ? [m[1], m[2]] : [m[2], m[1]];
    return ok(DateTime.fromObject({ year: Number(m[3].length === 2 ? `20${m[3]}` : m[3]), month: Number(mo), day: Number(d) }));
  }
  for (const f of ["d MMM yyyy", "d MMMM yyyy", "MMM d, yyyy", "MMMM d, yyyy", "MMM d yyyy", "MMMM d yyyy", "d-MMM-yyyy", "yyyy/M/d"]) {
    const d = DateTime.fromFormat(v, f, { locale: "en-US" });
    if (d.isValid) return ok(d);
  }
  return null;
}

export type RawCustomer = { name?: unknown; email?: unknown; phone?: unknown; jobDate?: unknown; timezone?: unknown };
/** The number is optional: text that is no phone number is left out instead of refusing the customer. */
const realPhone = (s: string) => { const n = s.replace(/\D/g, "").length; return n >= 7 && n <= 15 ? s : ""; };
/** Tidies one customer up and says what is wrong with it, if anything. An empty job date counts as today. */
export function readCustomer(raw: RawCustomer, tz: string, order: DateOrder = "dmy", now = new Date()): CustomerInput & { error: string } {
  const name = tidy(raw.name, 80), email = tidy(raw.email, 254).toLowerCase(), phone = realPhone(tidy(raw.phone, 40)), zone = tidy(raw.timezone, 60);
  const today = todayIn(tz, now), day = tidy(raw.jobDate, 60);
  const jobDate = day ? parseDay(day, order, tz) : today;
  const out = { name, email, phone, jobDate: jobDate ?? "", timezone: isZone(zone) ? zone : "" };
  const error = !name ? "The name is missing."
    : !email ? "The email is missing."
    : !isEmail(email) ? "This email address is not right."
    : !jobDate ? "The job date could not be read. Write it like 2026-10-20."
    : jobDate > DateTime.fromISO(today).plus({ years: 1 }).toISODate()! ? "The job date is more than a year away."
    : jobDate < DateTime.fromISO(today).minus({ years: 3 }).toISODate()! ? "The job was more than three years ago."
    : "";
  return { ...out, error };
}

const key = (h: string) => h.toLowerCase().replace(/[^a-z]+/g, "");
const COLUMNS: Record<"name" | "first" | "last" | "email" | "phone" | "jobDate" | "timezone", string[]> = {
  name: ["name", "fullname", "customer", "customername", "client", "clientname", "contact", "contactname"],
  first: ["firstname", "first", "givenname"], last: ["lastname", "last", "surname", "familyname"],
  email: ["email", "emailaddress", "mail", "customeremail", "emailid"],
  phone: ["phone", "phonenumber", "mobile", "mobilenumber", "cell", "telephone", "tel", "customerphone"],
  jobDate: ["jobdate", "date", "jobdoneat", "jobdone", "jobdoneon", "completed", "completedat", "completedon", "completiondate", "servicedate", "appointmentdate", "visitdate", "invoicedate"],
  timezone: ["timezone", "tz"],
};
/** Finds the columns by their heading. */
export function columnsOf(headers: string[]) {
  const find = (k: keyof typeof COLUMNS) => { for (const want of COLUMNS[k]) { const h = headers.find((x) => key(x) === want); if (h !== undefined) return h; } return undefined; };
  return { name: find("name"), first: find("first"), last: find("last"), email: find("email"), phone: find("phone"), jobDate: find("jobDate"), timezone: find("timezone") };
}
/** One customer sent by another tool. The fields may be named like the columns of a file: jobDoneAt, job_done_at, "Job date". */
export function readSent(body: Record<string, unknown>, tz: string, now = new Date()): CustomerInput & { error: string } {
  const flat = Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v === "string" || typeof v === "number").map(([k, v]) => [k, String(v)]));
  const c = columnsOf(Object.keys(flat)), at = (h?: string) => (h === undefined ? "" : flat[h]), day = at(c.jobDate);
  return readCustomer({ name: at(c.name).trim() || `${at(c.first)} ${at(c.last)}`, email: at(c.email), phone: at(c.phone), jobDate: day, timezone: at(c.timezone) }, tz, dateOrder([day], tz), now);
}
/** Every line of a file, checked. A second line with the same email is a repeat. Throws when a needed column is missing. */
export function readRows(headers: string[], rows: Record<string, string>[], tz: string, now = new Date()): FileRow[] {
  const c = columnsOf(headers), at = (r: Record<string, string>, h?: string) => (h === undefined ? "" : r[h] ?? "");
  if (!c.email || (!c.name && !c.first)) throw new Error("The first line has to name the columns: name (or first name and last name) and email.");
  const order = dateOrder(rows.map((r) => at(r, c.jobDate)), tz);
  return rows.map((r, i) => ({ line: i + 2, ...readCustomer({ name: at(r, c.name).trim() || `${at(r, c.first)} ${at(r, c.last)}`, email: at(r, c.email), phone: at(r, c.phone), jobDate: at(r, c.jobDate), timezone: at(r, c.timezone) }, tz, order, now) }));
}

// ---------- which review came from whom ----------

const words = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}'\s-]+/gu, " ").trim().split(/\s+/).filter(Boolean);
/** Same first name and the same first letter of the last name: "Maria Garcia" and "Maria G." or "maria garcia". */
export function likelySame(customer: string, reviewer: string): boolean {
  const a = words(customer), b = words(reviewer);
  if (!a.length || !b.length || a[0] !== b[0]) return false;
  if (a.length === 1 || b.length === 1) return a.length === b.length; // one name only: it has to be the whole name on both sides
  return [...a[a.length - 1]][0] === [...b[b.length - 1]][0];
}

/** A person who was asked: `first` and `last` email, text or WhatsApp message. */
export type Asked = { id: string; name: string; first: Date; last: Date };
export type SeenReview = { id: string; reviewer: string; at: Date | null; exact: boolean; firstSeen: Date };
/**
 * Pairs new reviews with the people asked in the 30 days before them, oldest review first. One review counts for one
 * person, and the one asked most recently wins. A date rounded by Google Maps ("3 weeks ago") only counts when the
 * review was not there yet at the time of asking.
 */
export function pairReviews(asked: Asked[], reviews: SeenReview[]): { asked: string; review: string }[] {
  const open = [...asked], out: { asked: string; review: string }[] = [];
  for (const r of reviews.filter((x) => x.at).sort((x, y) => x.at!.getTime() - y.at!.getTime())) {
    const at = r.at!.getTime();
    const hits = open.filter((p) => at >= p.first.getTime() && at <= p.last.getTime() + MATCH_DAYS * 86_400_000 && (r.exact || r.firstSeen > p.first) && likelySame(p.name, r.reviewer));
    if (!hits.length) continue;
    const best = hits.reduce((x, y) => (y.last > x.last ? y : x));
    out.push({ asked: best.id, review: r.id });
    open.splice(open.indexOf(best), 1);
  }
  return out;
}

/** 5 → "5 hours", 50 → "2 days". */
export function hoursText(h: number | null): string {
  if (h == null) return "–";
  if (h < 1) return "Under an hour";
  const [n, unit] = h < 48 ? [Math.round(h), "hour"] : [Math.round(h / 24), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

// ---------- the words ----------

const PHONE = /(?<![\w/.-])\+?\(?\d(?:[\s().-]?\d){8,13}(?![\w/-])/;
const LINK = /\bhttps?:\/\/\S+|\bwww\.\S+/i;
const REWARD = /\b(?:gift|vouchers?|coupons?|promo|discounts?|cash ?back|rewards?|prizes?|raffle|lucky draw|giveaways?|freebies?|loyalty points|refunds?|in (?:return|exchange))\b|\b\d{1,3}\s?% off\b|(?:₹|\$|£|€|\brs\.?)\s?\d+/i;
const FREE = /\bfree\b(?! to\b)/i;
const ONLY_GOOD = /\b(?:5|five)[\s-]?stars?\b|\b(?:good|great|positive|nice|best|excellent|amazing|glowing|perfect|top)\s+(?:\w+\s+)?(?:reviews?|ratings?|feedback)\b/i;
const STEER = /\b(?:not|un|less than)\s?-?(?:happy|satisfied|pleased)\b|\b(?:bad|negative|poor|low)\s+(?:reviews?|ratings?)\b|\b(?:before|instead of|rather than)\s+(?:you\s+)?(?:leav|post|writ)\w*/i;
const IF_HAPPY = /\b(?:only\s+)?if\s+you(?:'re|\s+(?:are|were|loved|liked|enjoyed))\b/i;
const CONTENT = /\b(?:mention|include|use the words?|write about|name)\b[^.!?\n]{0,60}\b(?:review|technician|staff|team|service|keyword|city)\b/i;

/**
 * Checks a personal line before it is emailed. Google allows asking for a review; it does not allow rewards, asking
 * for good reviews only, keeping unhappy customers away, or telling people what to write.
 */
export function askProblems(text: string): Problems {
  const s = text.trim(), blocking: string[] = [], warnings: string[] = [];
  if (!s) return { blocking, warnings, ok: true };
  const reward = s.match(REWARD), good = s.match(ONLY_GOOD);
  if (reward) blocking.push(`Take out "${reward[0].trim()}". Google does not allow giving anything for a review.`);
  else if (FREE.test(s)) warnings.push("“Free” can read as a reward for the review, which Google does not allow.");
  if (good) blocking.push(`Ask for a review, not "${good[0].trim()}". Google does not allow asking for good reviews only.`);
  if (STEER.test(s)) blocking.push("Do not send unhappy customers somewhere else. Google wants every customer to get the same link.");
  else if (IF_HAPPY.test(s)) warnings.push("Asking only happy customers is close to asking for good reviews only. Ask everyone the same way.");
  if (CONTENT.test(s)) blocking.push("Do not tell the customer what to write. Google does not allow asking for certain words, services or names.");
  if (PHONE.test(s)) blocking.push("Leave the phone number out. The customer can simply answer the email.");
  if (LINK.test(s)) blocking.push("Leave other links out. The email already carries the review link.");
  return { blocking, warnings, ok: !blocking.length };
}

/** The first name for a greeting; an empty one gives "Hi,". */
export const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";
/** The text for SMS and WhatsApp. The same words for everybody. */
export function askMessage(name: string, business: string, link: string): string {
  const n = firstOf(name);
  return `Hi${n ? ` ${n}` : ""}, thanks for choosing ${business.trim() || "us"}! Would you share your experience in a short Google review? It takes a minute: ${link}`;
}
/** Digits for wa.me; empty when it is no full number. */
export function waDigits(phone: string): string {
  const d = phone.replace(/\D/g, "").replace(/^00/, "");
  return d.length >= 8 && d.length <= 15 ? d : "";
}
/** Without a number, WhatsApp asks which chat to send it to. */
export const waLink = (phone: string, text: string) => `https://wa.me/${waDigits(phone)}?text=${encodeURIComponent(text)}`;
export const smsLink = (phone: string, text: string) => `sms:${phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(text)}`;
