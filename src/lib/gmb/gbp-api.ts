// Phase 2 of the Businesses hub: Google Business Profile APIs, for profiles a user connects with Google.
//
// Business profiles (/gmb/businesses/google) reads accounts and locations through this file. It is
// switched on by GBP_API_ENABLED=1, set only after Google approves the project for Business Profile
// API access (see docs/google-business-profile.md): before that every call fails with 403 / quota 0.
//
// Every function takes a Google access token for the user who connected the profile; this file
// never stores, logs or returns tokens. Errors carry Google's status and reason, never the token.
import "server-only";
import type { Happening } from "./posts/types";

/** The one scope needed: read the profile, reviews and numbers; reply to reviews; post. */
export const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";

/** Turned on only after Google approves the project (quota shows 300 QPM instead of 0). */
export const gbpEnabled = () => process.env.GBP_API_ENABLED === "1";

const ACCOUNTS = "https://mybusinessaccountmanagement.googleapis.com/v1";
const INFO = "https://mybusinessbusinessinformation.googleapis.com/v1";
const PERF = "https://businessprofileperformance.googleapis.com/v1";
const V4 = "https://mybusiness.googleapis.com/v4";
const VERIFY = "https://mybusinessverifications.googleapis.com/v1";

export class GbpError extends Error {
  constructor(public status: number, public reason: string, message: string) { super(message); this.name = "GbpError"; }
  /** The connection must be made again (token revoked, password changed, scope removed). */
  get needsReconnect() { return this.status === 401; }
  /** The project has no API access yet, or the user does not manage this profile. */
  get noAccess() { return this.status === 403; }
}

/** Plain words for a Google error, safe to show to the user. */
export function plainGbpError(e: unknown): string {
  if (!(e instanceof GbpError)) return "Google could not be reached. Try again in a minute.";
  if (e.needsReconnect) return "The Google connection has ended. Reconnect Google to carry on.";
  if (e.reason === "RATE_LIMIT_EXCEEDED" || e.status === 429) return "Google asked us to slow down. Try again in a minute.";
  if (/SERVICE_DISABLED|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(e.reason)) return "Business Profile access is not switched on for this app yet.";
  if (e.noAccess) return "This Google account does not manage that profile, or the app is not approved by Google yet.";
  if (e.status === 404) return "Google no longer has that profile.";
  return "Google refused the request. Try again later.";
}

type Fetch = typeof fetch;

async function call<T>(token: string, url: string, init: RequestInit = {}, f: Fetch = fetch): Promise<T> {
  const res = await f(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    signal: init.signal ?? AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const text = await res.text();
  const body = text ? (JSON.parse(text) as unknown) : {};
  if (!res.ok) {
    const err = (body as { error?: { message?: string; status?: string; details?: { reason?: string }[] } }).error;
    const reason = err?.details?.find((d) => d.reason)?.reason || err?.status || String(res.status);
    throw new GbpError(res.status, reason, `Google Business Profile API ${res.status} ${reason}`);
  }
  return body as T;
}

// ---------- accounts and locations ----------

export type GbpAccount = { name: string; accountName: string; type: string; verificationState?: string };

/** Accounts the user can manage: their own, and location groups / organizations shared with them. */
export async function listAccounts(token: string, f?: Fetch): Promise<GbpAccount[]> {
  const out: GbpAccount[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ pageSize: "20", ...(pageToken ? { pageToken } : {}) });
    const r = await call<{ accounts?: GbpAccount[]; nextPageToken?: string }>(token, `${ACCOUNTS}/accounts?${q}`, {}, f);
    out.push(...(r.accounts ?? []));
    pageToken = r.nextPageToken ?? "";
  } while (pageToken && out.length < 2000);
  return out;
}

export type GbpLocation = {
  /** "locations/123…": the id the Performance API uses */
  name: string;
  title: string;
  storefrontAddress?: { addressLines?: string[]; locality?: string; administrativeArea?: string; postalCode?: string; regionCode?: string };
  websiteUri?: string;
  phoneNumbers?: { primaryPhone?: string };
  categories?: { primaryCategory?: { displayName?: string } };
  metadata?: { placeId?: string; mapsUri?: string; newReviewUri?: string; hasVoiceOfMerchant?: boolean };
  /** OPEN, CLOSED_TEMPORARILY or CLOSED_PERMANENTLY */
  openInfo?: { status?: string };
  /** set for a business that serves customers at their place; such a profile may hide its address */
  serviceArea?: { businessType?: string };
};

const READ_MASK = "name,title,storefrontAddress,websiteUri,phoneNumbers,categories.primaryCategory,metadata,openInfo,serviceArea";

/** Every location in one account ("accounts/123"), with the Place ID that joins it to a PitchGix business. */
export async function listLocations(token: string, account: string, f?: Fetch): Promise<GbpLocation[]> {
  if (!/^accounts\/\d+$/.test(account)) throw new Error("Not a Business Profile account name.");
  const out: GbpLocation[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ readMask: READ_MASK, pageSize: "100", ...(pageToken ? { pageToken } : {}) });
    const r = await call<{ locations?: GbpLocation[]; nextPageToken?: string }>(token, `${INFO}/${account}/locations?${q}`, {}, f);
    out.push(...(r.locations ?? []));
    pageToken = r.nextPageToken ?? "";
  } while (pageToken && out.length < 5000);
  return out;
}

/** One location ("locations/123"), read again from Google when the user adds it. */
export async function getLocation(token: string, location: string, f?: Fetch): Promise<GbpLocation> {
  if (!/^locations\/\d+$/.test(location)) throw new Error("Not a Business Profile location name.");
  return call<GbpLocation>(token, `${INFO}/${location}?readMask=${encodeURIComponent(READ_MASK)}`, {}, f);
}

/** Google's answer to "may the owner manage this profile, and if not, why?". Needs the My Business Verifications API. */
export type MerchantState = {
  hasVoiceOfMerchant?: boolean; hasBusinessAuthority?: boolean;
  complyWithGuidelines?: { recommendationReason?: string };
  waitForVoiceOfMerchant?: object; resolveOwnershipConflict?: object; verify?: { hasPendingVerification?: boolean };
};
export async function merchantState(token: string, location: string, f?: Fetch): Promise<MerchantState> {
  if (!/^locations\/\d+$/.test(location)) throw new Error("Not a Business Profile location name.");
  return call<MerchantState>(token, `${VERIFY}/${location}/VoiceOfMerchantState`, {}, f);
}

// ---------- performance ----------

export const DAILY_METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "CALL_CLICKS", "WEBSITE_CLICKS", "BUSINESS_DIRECTION_REQUESTS",
] as const;
export type DailyMetric = (typeof DAILY_METRICS)[number];

type DateParts = { year: number; month: number; day: number };
type MultiSeries = {
  multiDailyMetricTimeSeries?: {
    dailyMetricTimeSeries?: { dailyMetric: DailyMetric; timeSeries?: { datedValues?: { date: DateParts; value?: string }[] } }[];
  }[];
};

export type DailyValue = { date: string; metric: DailyMetric; value: number };

const iso = (d: DateParts) => `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

/** Google's answer as flat rows. A day Google left out has the value 0. */
export function parseDailyMetrics(body: MultiSeries): DailyValue[] {
  const out: DailyValue[] = [];
  for (const m of body.multiDailyMetricTimeSeries ?? []) {
    for (const s of m.dailyMetricTimeSeries ?? []) {
      for (const v of s.timeSeries?.datedValues ?? []) out.push({ date: iso(v.date), metric: s.dailyMetric, value: Number(v.value ?? 0) || 0 });
    }
  }
  return out;
}

/** Daily views, calls, website clicks and direction requests of one location ("locations/123"), dates inclusive. */
export async function fetchDailyMetrics(token: string, location: string, from: Date, to: Date, f?: Fetch): Promise<DailyValue[]> {
  if (!/^locations\/\d+$/.test(location)) throw new Error("Not a Business Profile location name.");
  const q = new URLSearchParams();
  for (const m of DAILY_METRICS) q.append("dailyMetrics", m);
  const part = (prefix: string, d: Date) => {
    q.set(`dailyRange.${prefix}_date.year`, String(d.getUTCFullYear()));
    q.set(`dailyRange.${prefix}_date.month`, String(d.getUTCMonth() + 1));
    q.set(`dailyRange.${prefix}_date.day`, String(d.getUTCDate()));
  };
  part("start", from); part("end", to);
  return parseDailyMetrics(await call<MultiSeries>(token, `${PERF}/${location}:fetchMultiDailyMetricsTimeSeries?${q}`, {}, f));
}

export type Totals = { views: number; calls: number; websiteClicks: number; directions: number };

export function totals(rows: DailyValue[]): Totals {
  const sum = (pred: (m: DailyMetric) => boolean) => rows.filter((r) => pred(r.metric)).reduce((a, r) => a + r.value, 0);
  return {
    views: sum((m) => m.startsWith("BUSINESS_IMPRESSIONS_")),
    calls: sum((m) => m === "CALL_CLICKS"),
    websiteClicks: sum((m) => m === "WEBSITE_CLICKS"),
    directions: sum((m) => m === "BUSINESS_DIRECTION_REQUESTS"),
  };
}

/**
 * The customer-actions half of the visibility score, 0–50: calls, direction requests and website clicks
 * per 100 profile views. 20 actions per 100 views (a very strong profile) is full marks. Null without views.
 */
export function actionsScore(t: Totals): number | null {
  if (t.views <= 0) return null;
  const per100 = ((t.calls + t.directions + t.websiteClicks) / t.views) * 100;
  return Math.min(50, Math.round(per100 * 2.5));
}

// ---------- reviews ----------

export type GbpReview = {
  name: string; reviewId: string; starRating: "ONE" | "TWO" | "THREE" | "FOUR" | "FIVE" | "STAR_RATING_UNSPECIFIED";
  comment?: string; createTime: string; updateTime: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean; profilePhotoUrl?: string };
  /** Google checks a reply before customers see it: PENDING, then APPROVED or REJECTED with a policyViolation */
  reviewReply?: { comment: string; updateTime: string; reviewReplyState?: string; policyViolation?: string };
  reviewReplyUrl?: string;
};

/** Newest reviews of a location. `parent` is "accounts/1/locations/2" (the v4 API needs the account too). */
export async function listReviews(token: string, parent: string, pageToken = "", f?: Fetch) {
  if (!/^accounts\/\d+\/locations\/\d+$/.test(parent)) throw new Error("Not a Business Profile location.");
  const q = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc", ...(pageToken ? { pageToken } : {}) });
  return call<{ reviews?: GbpReview[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string }>(token, `${V4}/${parent}/reviews?${q}`, {}, f);
}

const REVIEW = /^accounts\/\d+\/locations\/\d+\/reviews\/[A-Za-z0-9_-]+$/;

/** One review as it is on Google now, e.g. to see that nobody answered it in the meantime. */
export async function getReview(token: string, reviewName: string, f?: Fetch) {
  if (!REVIEW.test(reviewName)) throw new Error("Not a review.");
  return call<GbpReview>(token, `${V4}/${reviewName}`, {}, f);
}

/** Posts or replaces the owner's reply: after the user pressed Post, or by the autopilot they switched on (Reviews). */
export async function replyToReview(token: string, reviewName: string, comment: string, f?: Fetch) {
  if (!REVIEW.test(reviewName)) throw new Error("Not a review.");
  const text = comment.trim();
  if (!text || text.length > 4096) throw new Error("A reply is 1 to 4,096 characters.");
  return call<{ comment: string; updateTime: string }>(token, `${V4}/${reviewName}/reply`, { method: "PUT", body: JSON.stringify({ comment: text }) }, f);
}

export const STARS: Record<GbpReview["starRating"], number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, STAR_RATING_UNSPECIFIED: 0 };

// ---------- posts ----------

const PARENT = /^accounts\/\d+\/locations\/\d+$/;

/**
 * Publishes a standard post. Google fetches `imageUrl` itself, so it must be public. `button`: Google's action
 * type; CALL uses the profile's own number and takes no link.
 */
const gDate = (d: string) => { const [year, month, day] = d.split("-").map(Number); return { year, month, day }; };
const gTime = (t: string) => { const [hours, minutes] = t.split(":").map(Number); return { hours, minutes, seconds: 0, nanos: 0 }; };
/** Google wants a title and all four of start day, start time, end day, end time for an event and for an offer. */
function eventAndOffer(h: Happening) {
  if (!h.title || ![h.from, h.to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || ![h.fromTime, h.toTime].every((x) => /^\d{2}:\d{2}$/.test(x))) throw new Error("The post needs a title, a start and an end.");
  const offer = { ...(h.coupon ? { couponCode: h.coupon } : {}), ...(h.link ? { redeemOnlineUrl: h.link } : {}), ...(h.terms ? { termsConditions: h.terms } : {}) };
  return {
    topicType: h.kind === "event" ? "EVENT" : "OFFER",
    event: { title: h.title, schedule: { startDate: gDate(h.from), startTime: gTime(h.fromTime), endDate: gDate(h.to), endTime: gTime(h.toTime) } },
    ...(h.kind === "offer" ? { offer } : {}),
  };
}

export async function createLocalPost(token: string, parent: string, o: { text: string; imageUrl?: string; button?: { type: string; url?: string }; happening?: Happening | null }, f?: Fetch) {
  if (!PARENT.test(parent)) throw new Error("Not a Business Profile location.");
  // Google ignores the button of an offer
  const text = o.text.trim(), b = o.happening?.kind === "offer" ? undefined : o.button;
  if (!text || text.length > 1500) throw new Error("A post is 1 to 1,500 characters.");
  if (b && b.type !== "CALL" && !b.url) throw new Error("The post's button has no link.");
  return call<{ name: string; state?: string; searchUrl?: string }>(token, `${V4}/${parent}/localPosts`, {
    method: "POST",
    body: JSON.stringify({
      languageCode: "en", summary: text, ...(o.happening ? eventAndOffer(o.happening) : { topicType: "STANDARD" }),
      ...(o.imageUrl ? { media: [{ mediaFormat: "PHOTO", sourceUrl: o.imageUrl }] } : {}),
      ...(b ? { callToAction: { actionType: b.type, ...(b.type === "CALL" ? {} : { url: b.url }) } } : {}),
    }),
  }, f);
}

type GbpDate = { year?: number; month?: number; day?: number };
type GbpTime = { hours?: number; minutes?: number };
export type GbpPost = {
  name: string; summary?: string; topicType?: string; state?: string; createTime?: string; scheduledTime?: string; searchUrl?: string;
  callToAction?: { actionType?: string; url?: string }; media?: { mediaFormat?: string; googleUrl?: string }[];
  event?: { title?: string; schedule?: { startDate?: GbpDate; startTime?: GbpTime; endDate?: GbpDate; endTime?: GbpTime } }; offer?: { couponCode?: string; termsConditions?: string };
};
/** The newest 100 posts of a profile, whoever made them. */
export async function listLocalPosts(token: string, parent: string, f?: Fetch): Promise<GbpPost[]> {
  if (!PARENT.test(parent)) throw new Error("Not a Business Profile location.");
  return (await call<{ localPosts?: GbpPost[] }>(token, `${V4}/${parent}/localPosts?pageSize=100`, {}, f)).localPosts ?? [];
}
export async function deleteLocalPost(token: string, parent: string, name: string, f?: Fetch) {
  if (!PARENT.test(parent) || !name.startsWith(`${parent}/localPosts/`) || !/^[\w-]+$/.test(name.slice(parent.length + 12))) throw new Error("Not a post of this profile.");
  await call(token, `${V4}/${name}`, { method: "DELETE" }, f);
}

/** The business's own photos (no logo, no cover, none from customers), newest first. */
export async function listOwnPhotos(token: string, parent: string, f?: Fetch): Promise<{ name: string; url: string }[]> {
  if (!PARENT.test(parent)) throw new Error("Not a Business Profile location.");
  type Media = { name?: string; mediaFormat?: string; googleUrl?: string; createTime?: string; attribution?: unknown; locationAssociation?: { category?: string }; dimensions?: { widthPixels?: number; heightPixels?: number } };
  const r = await call<{ mediaItems?: Media[] }>(token, `${V4}/${parent}/media?pageSize=200`, {}, f);
  return (r.mediaItems ?? [])
    .filter((m) => m.name && m.googleUrl && m.mediaFormat === "PHOTO" && !m.attribution && !["LOGO", "PROFILE", "COVER"].includes(m.locationAssociation?.category ?? "") && Math.min(m.dimensions?.widthPixels ?? 1e4, m.dimensions?.heightPixels ?? 1e4) >= 250)
    .sort((a, b) => (b.createTime ?? "").localeCompare(a.createTime ?? "")).map((m) => ({ name: m.name!, url: m.googleUrl! }));
}

/** The services on a profile, in words. Google's own service types only come as an id, which holds the words. */
export async function listServices(token: string, location: string, f?: Fetch): Promise<string[]> {
  if (!/^locations\/\d+$/.test(location)) throw new Error("Not a Business Profile location name.");
  type Item = { structuredServiceItem?: { serviceTypeId?: string }; freeFormServiceItem?: { label?: { displayName?: string } } };
  const r = await call<{ serviceItems?: Item[] }>(token, `${INFO}/${location}?readMask=serviceItems`, {}, f);
  return (r.serviceItems ?? []).map((s) => s.freeFormServiceItem?.label?.displayName ?? (s.structuredServiceItem?.serviceTypeId ?? "").replace(/^.*:/, "").replace(/_/g, " ")).map((s) => s.trim()).filter(Boolean);
}

/** What people searched before they saw the profile, over the last 3 full months, most often first. */
export async function listSearchTerms(token: string, location: string, now = new Date(), f?: Fetch): Promise<string[]> {
  if (!/^locations\/\d+$/.test(location)) throw new Error("Not a Business Profile location name.");
  const q = new URLSearchParams({ pageSize: "100" });
  for (const [k, back] of [["start", 3], ["end", 1]] as const) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    q.set(`monthlyRange.${k}_month.year`, String(d.getUTCFullYear())); q.set(`monthlyRange.${k}_month.month`, String(d.getUTCMonth() + 1));
  }
  const r = await call<{ searchKeywordsCounts?: { searchKeyword?: string; insightsValue?: { value?: string } }[] }>(token, `${PERF}/${location}/searchkeywords/impressions/monthly?${q}`, {}, f);
  return (r.searchKeywordsCounts ?? []).sort((a, b) => Number(b.insightsValue?.value ?? 0) - Number(a.insightsValue?.value ?? 0)).map((x) => x.searchKeyword ?? "").filter(Boolean);
}
