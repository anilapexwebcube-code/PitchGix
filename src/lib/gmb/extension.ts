// The PitchGix browser extension reads a Google Maps listing; this turns what it read into
// audit values. Pure functions, safe on the client and the server.
import { z } from "zod";
import type { ReviewInsights } from "./types";

export type ExtReview = { id: string; author: string; stars: number | null; ago: string; text: string; replied: boolean; reply: string };
export type ExtPlace = {
  name: string; category: string; rating: number | null; reviews: number | null; address: string; phone: string;
  website: string; plusCode: string; hoursSet: "yes" | "no" | "unknown"; claimLink: boolean; cid: string; url: string;
};
export type ExtResult =
  | { ok: true; place: ExtPlace; missing: string[];
      reviews: { histogram: number[] | null; sortedNewest: boolean; signedOut: boolean; signInAsked: boolean; total: number | null; list: ExtReview[] } }
  | { ok: false; error: string };

/** Days behind Google's "3 weeks ago" label (its lower bound), or null if the label is not understood. */
export function agoDays(label: string): number | null {
  const m = label.trim().match(/^(a|an|\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i);
  if (!m) return null;
  const n = /^an?$/i.test(m[1]) ? 1 : Number(m[1]);
  const unit = m[2].toLowerCase();
  const per: Record<string, number> = { second: 0, minute: 0, hour: 0, day: 1, week: 7, month: 30, year: 365 };
  return n * per[unit];
}

export function insightsFrom(r: Extract<ExtResult, { ok: true }>["reviews"], total: number): ReviewInsights {
  const list = r.list;
  const complete = total > 0 && list.length >= total;
  // newest first (or every review read): the 30 / 90 day counts are then exact for Google's labels
  const ordered = r.sortedNewest || complete;
  const ages = list.map((x) => agoDays(x.ago));
  const known = ages.every((a) => a != null);
  const oldest = known && ages.length ? Math.max(...(ages as number[])) : -1;
  // exact only when every review was read, or the newest-first list reaches past the limit
  const count = (limit: number) => (known && (complete || (r.sortedNewest && oldest >= limit)) ? ages.filter((a) => (a as number) < limit).length : null);
  const newest = list.map((x, i) => ({ x, a: ages[i] })).filter((v) => v.a != null).sort((p, q) => (p.a as number) - (q.a as number))[0];
  const negatives = list.filter((x) => x.stars != null && x.stars <= 2 && !x.replied);
  return {
    read: list.length,
    total,
    complete,
    sortedNewest: r.sortedNewest,
    replied: list.filter((x) => x.replied).length,
    last30: count(30),
    last90: count(90),
    newestAgo: ordered && newest ? newest.x.ago : "",
    negativeUnreplied: negatives.length,
    toAnswer: negatives.slice(0, 10).map((x) => ({ author: x.author.slice(0, 120), stars: x.stars as number, ago: x.ago.slice(0, 40), text: x.text.slice(0, 400) })),
    readAt: new Date().toISOString(),
  };
}

/** Server-side check of what the form sends back. */
export const ReviewInsightsSchema = z.object({
  read: z.number().int().min(0).max(100_000),
  total: z.number().int().min(0).max(10_000_000),
  complete: z.boolean(),
  sortedNewest: z.boolean(),
  replied: z.number().int().min(0).max(100_000),
  last30: z.number().int().min(0).max(100_000).nullable(),
  last90: z.number().int().min(0).max(100_000).nullable(),
  newestAgo: z.string().max(40),
  negativeUnreplied: z.number().int().min(0).max(100_000),
  toAnswer: z.array(z.object({ author: z.string().max(120), stars: z.number().int().min(1).max(2), ago: z.string().max(40), text: z.string().max(400) })).max(10),
  readAt: z.string().datetime(),
});
