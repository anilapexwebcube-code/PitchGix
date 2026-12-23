// Pure rules of the Reviews inbox: what may go into a reply or a post, template fill-ins, and how a review
// read again is compared with the saved copy. No server code: the pages use the same checks while typing.
import { agoDays } from "../extension";
import type { PostImage, ReviewVersion } from "./types";

/** Google measures a reply in bytes, not characters (accounts.locations.reviews, ReviewReply.comment). */
export const REPLY_BYTES = 4096;
export const POST_CHARS = 1500;
/** Longer than this, most people only see the start of the post. */
export const POST_COMFORT = 600;
export const bytesOf = (s: string) => new TextEncoder().encode(s).length;

/** `blocking` stops posting; `warnings` are for the person to judge. The autopilot posts only when both are empty. */
export type Problems = { blocking: string[]; warnings: string[]; ok: boolean };
const problems = (blocking: string[], warnings: string[]): Problems => ({ blocking, warnings, ok: !blocking.length });

const PHONE = /(?<![\w/.-])\+?\(?\d(?:[\s().-]?\d){8,13}(?![\w/-])/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const LINK = /\bhttps?:\/\/\S+|\bwww\.\S+/i;
const LEFTOVER = /\{[a-z_]+\}|\[[^\]\n]{1,60}\]/i;
const OFFER = /\b(?:gift ?cards?|vouchers?|coupons?|promo ?codes?|discounts?|cash ?back|refund(?:s|ed)?|compensat\w+|free of charge|on the house|freebies?)\b|\b\d{1,3}\s?% off\b/i;
const CHANGE_REVIEW = /\b(?:updat|chang|edit|remov|delet|revis|amend|reconsider|tak(?:e|ing) down)\w*\b[^.!?\n]{0,40}\b(?:reviews?|ratings?|stars?)\b/i;
const LEGAL = /\b(?:lawyers?|solicitors?|attorneys?|legal action|lawsuit|sue|suing|defamation|defamatory|libel\w*|slander\w*)\b/i;

/** Checks a reply before it is posted. */
export function replyProblems(text: string, reviewer = ""): Problems {
  const s = text.trim(), blocking: string[] = [], warnings: string[] = [];
  if (!s) return problems(["Write the reply first."], []);
  const over = bytesOf(s) - REPLY_BYTES;
  if (over > 0) blocking.push(`Google takes replies up to ${REPLY_BYTES.toLocaleString("en-US")} bytes. Shorten this one a little.`);
  const left = s.match(LEFTOVER);
  if (left) blocking.push(`"${left[0]}" is still in the text. Replace it with the real words.`);
  const change = CHANGE_REVIEW.test(s), offer = s.match(OFFER);
  if (change && offer) blocking.push("Do not offer something for changing or removing a review. Google does not allow it.");
  else if (change) warnings.push("Asking for a changed or removed review can read as pressure. Fix the problem and let the customer decide.");
  else if (offer) warnings.push(`"${offer[0]}" in a public reply is a promise everyone can read. Make offers privately.`);
  if (PHONE.test(s)) warnings.push("Leave the phone number out. The business's number is already on the profile, and a customer's number is private.");
  if (EMAIL.test(s)) warnings.push("Check the email address: the business's own is fine, a customer's is private.");
  if (LINK.test(s)) warnings.push("A link in a reply can read as advertising.");
  if (LEGAL.test(s)) warnings.push("Keep legal talk out of a public reply. Take it up privately.");
  const surname = reviewer.trim().split(/\s+/).slice(1).find((w) => w.replace(/[^\p{L}]/gu, "").length > 1);
  if (surname && new RegExp(`(?<!\\p{L})${surname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "iu").test(s)) warnings.push("It uses the reviewer's full name. The first name is enough.");
  return problems(blocking, warnings);
}

/** Checks a post made from a review. */
export function postProblems(text: string): Problems {
  const s = text.trim(), blocking: string[] = [], warnings: string[] = [];
  if (s.length < 10) return problems(["Write a sentence or two for the post."], []);
  if (s.length > POST_CHARS) blocking.push(`Google takes posts up to ${POST_CHARS.toLocaleString("en-US")} characters.`);
  const left = s.match(LEFTOVER);
  if (left) blocking.push(`"${left[0]}" is still in the text. Replace it with the real words.`);
  if (PHONE.test(s)) blocking.push("Take the phone number out of the post. The profile has its own call button.");
  if (EMAIL.test(s)) warnings.push("An email address in a post is public. Leave it out unless you want it there.");
  if (LINK.test(s)) warnings.push("Links in the text do not open. The post's button carries the link.");
  if (s.length > POST_COMFORT && s.length <= POST_CHARS) warnings.push("Short posts read best: most people see only the first lines.");
  return problems(blocking, warnings);
}

// ---------- names, quotes, templates ----------

/** The first name to greet with, or "" when the display name is not a person's name ("A Google user", "xX99"). */
export function firstName(reviewer: string): string {
  const s = reviewer.trim();
  if (!s || /google user/i.test(s)) return "";
  const w = s.split(/\s+/)[0].replace(/[.,]+$/, "");
  if (!/^[\p{L}\p{M}'’-]{2,30}$/u.test(w)) return "";
  return w === w.toUpperCase() || w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w;
}

export const FILL_INS = [
  { key: "{first_name}", label: "First name" },
  { key: "{business_name}", label: "Business name" },
  { key: "{service}", label: "Service" },
  { key: "{city}", label: "City" },
] as const;

/** The first of the business's search terms or services that the review itself names. */
export function serviceNamed(comment: string, services: string[]): string {
  const hay = ` ${comment.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return services.find((s) => clean(s) && hay.includes(` ${clean(s)} `)) ?? "";
}

/**
 * Fills a template. A part in [square brackets] is left out when a fill-in inside it is empty; outside
 * brackets an empty fill-in just disappears, with the space or comma before it.
 */
export function fillTemplate(text: string, v: { first_name: string; business_name: string; service: string; city: string }): string {
  const value = (k: string) => (v as Record<string, string>)[k] ?? "";
  const keys = /\{(first_name|business_name|service|city)\}/g;
  return text
    .replace(/\[([^\][]*)\]/g, (_m, part: string) => ([...part.matchAll(keys)].some((m) => !value(m[1])) ? "" : part))
    .replace(/([ ,]*)\{(first_name|business_name|service|city)\}/g, (_m, before: string, k: string) => (value(k) ? before + value(k) : ""))
    .replace(/[ \t]{2,}/g, " ").replace(/ +([.,!?])/g, "$1").trim();
}

/** A short quote for the picture: whole sentences when they fit, else cut at a word. */
export function quoteOf(comment: string, max = 170): string {
  const s = comment.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  let out = "";
  for (const m of s.match(/[^.!?।]+[.!?।]+/g) ?? []) { if ((out + m).trim().length > max) break; out += m; }
  if (out.trim().length >= 40) return out.trim();
  return s.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[,;:\s-]+$/, "") + "…";
}

/** A review can become a post when it is a 4 or 5 star one with something to quote. */
export const canBePost = (r: { stars: number; comment: string }) => r.stars >= 4 && r.comment.trim().length >= 15;

export const imageOf = (r: { stars: number; comment: string; reviewer: string }, business: string, name?: string): PostImage => ({
  stars: r.stars, quote: quoteOf(r.comment), name: (name ?? (firstName(r.reviewer) || "A happy customer")).slice(0, 40), business: business.slice(0, 80),
});

// ---------- reading a review again ----------

/** Google adds its own translation to a review's text: keep what the customer wrote. */
export function originalText(comment: string): string {
  const s = comment.replace(/\r\n?/g, "\n");
  const orig = s.match(/\(Original\)\s*([\s\S]*)$/);
  if (orig) return orig[1].trim();
  return s.replace(/\s*\(Translated by Google\)[\s\S]*$/, "").trim();
}

/** When a review was written, from Google Maps' "3 weeks ago" (its lower bound). */
export function dateFromAgo(ago: string, now = Date.now()): Date | null {
  const d = agoDays(ago);
  return d == null ? null : new Date(now - d * 86_400_000);
}

const flat = (s: string) => s.replace(/\s+/g, " ").replace(/…$|\.\.\.$/, "").trim();

/**
 * True when the reviewer changed the review. Text read off the Maps page (`loose`) may be cut short, so there
 * one text being the start of the other is not a change.
 */
export function wasEdited(old: { stars: number; comment: string }, now: { stars: number; comment: string }, loose: boolean): boolean {
  if (old.stars !== now.stars && now.stars > 0 && old.stars > 0) return true;
  const a = flat(old.comment), b = flat(now.comment);
  if (a === b) return false;
  if (!loose) return true;
  return !!a && !!b && !a.startsWith(b) && !b.startsWith(a);
}

export const addVersion = (history: ReviewVersion[], old: ReviewVersion) => [old, ...history].slice(0, 10);

/** Reviews per calendar month, the last `n` months, oldest first. `rows` are "YYYY-MM" with a count. */
export function monthBars(rows: { month: string; n: number }[], n = 6, now = new Date()) {
  const by = new Map(rows.map((r) => [r.month, r.n]));
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1));
    const key = d.toISOString().slice(0, 7);
    return { key, label: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), count: by.get(key) ?? 0 };
  });
}

/** Whether the autopilot may post this reply on its own, and if not, why it waits for a person. */
export function holdReason(o: { stars: number; floor: number; approveBelow: boolean; connected: boolean; riskFlags: string[]; reply: string; reviewer: string }): string {
  if (!o.connected) return "Replies can't be posted from here until this business's Google profile is connected.";
  if (o.riskFlags.length) return `Read this one yourself: ${o.riskFlags.join(", ").toLowerCase()}.`;
  const p = replyProblems(o.reply, o.reviewer);
  if (!p.ok || p.warnings.length) return "The written reply needs a look before it goes out.";
  if (o.stars < o.floor && o.approveBelow) return `Under your ${o.floor}-star limit.`;
  return "";
}
