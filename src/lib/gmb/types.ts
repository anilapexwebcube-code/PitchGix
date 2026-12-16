// Shapes stored for the Business Profile audit. Safe to import from client components.
import type { PlaceDetails } from "./places";
export type { DayHours, PlaceAttribute, PlaceDetails } from "./places";

/** "yes" / "no", or "unknown" when the teammate could not see it. */
export type YesNo = "yes" | "no" | "unknown";

/**
 * What the teammate read from the client's Business Profile dashboard (or Google Maps).
 * Empty string / null = not entered, so the check that needs it is marked "not measured".
 */
export type ProfileEntry = {
  /** where these values were read: the owner's dashboard, the public Maps listing, or none (no profile) */
  source: "dashboard" | "maps" | "none";
  hasProfile: YesNo;
  verified: YesNo;
  businessName: string;
  primaryCategory: string;
  additionalCategories: number | null;
  description: string;
  phone: string;
  /** the website link exactly as it is on the profile */
  websiteLink: string;
  address: string;
  hoursSet: YesNo;
  photos: number | null;
  rating: number | null;
  reviews: number | null;
  /** star counts 5..1 from the dashboard, if read */
  stars: [number | null, number | null, number | null, number | null, number | null];
  reviewsLast30: number | null;
  unrepliedReviews: number | null;
  services: number | null;
  postsLast30: number | null;
  /** "na" when the business has no use for bookings */
  bookingLink: YesNo | "na";
  /** the day the values were read (yyyy-mm-dd) */
  readOn: string;
  /** what the browser extension read from the public reviews; missing on audits typed by hand */
  reviewInsights?: ReviewInsights | null;
};

/** One review that needs an answer: 1 or 2 stars and no reply from the owner. */
export type ReviewToAnswer = { author: string; stars: number; ago: string; text: string };

/**
 * Read by the PitchGix browser extension from the public Google Maps reviews.
 * Dates are Google's own "2 weeks ago" labels, so the 30 / 90 day counts follow them.
 */
export type ReviewInsights = {
  /** reviews the extension could read, and the total Google shows */
  read: number;
  total: number;
  /** every review was read, so the counts below cover all of them */
  complete: boolean;
  /** the reviews were sorted newest first, so the 30 / 90 day counts are right */
  sortedNewest: boolean;
  replied: number;
  last30: number | null;
  last90: number | null;
  /** Google's label for the newest review, e.g. "a week ago" */
  newestAgo: string;
  /** 1 and 2 star reviews without a reply, among the ones read */
  negativeUnreplied: number;
  toAnswer: ReviewToAnswer[];
  /** ISO time the extension read them */
  readAt: string;
};

export type StepName = "listing" | "rank" | "grid" | "website" | "ai" | "speed_mobile" | "speed_desktop";
/** in the order they run: the listing first (its location is needed for the map steps) */
export const STEPS: StepName[] = ["listing", "rank", "grid", "website", "ai", "speed_mobile", "speed_desktop"];
export const MAP_STEPS: StepName[] = ["listing", "rank", "grid"];
export const SITE_STEPS: StepName[] = ["website", "ai", "speed_mobile", "speed_desktop"];

export type StepResult<T> = { ok: true; at: string; data: T } | { ok: false; at: string; error: string };

export type WebsiteData = {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  https: boolean;
  title: string;
  metaDescription: string;
  h1: string[];
  words: number;
  /** @type values found in JSON-LD on the page as served (not added later by JavaScript) */
  schemaTypes: string[];
  localBusinessSchema: boolean;
  schemaSameAs: string[];
  schemaHasMapsLink: boolean;
  schemaPhone: string;
  /** NAP found in the page text */
  napName: boolean | null;
  napPhone: boolean | null;
  napAddress: boolean | null;
  socials: string[];
  sitemapUrlCount: number | null;
  /** per tracked keyword: a URL in the sitemap whose path holds every word of it */
  keywordPages: { keyword: string; url: string | null }[];
};

export type CrawlerResult = { name: string; userAgent: string; robotsAllowed: boolean | null; httpStatus: number | null; canRead: boolean | null; note: string };
export type AiData = { robotsTxtFound: boolean; crawlers: CrawlerResult[] };

export type SpeedData = {
  strategy: "mobile" | "desktop";
  performance: number | null;
  seo: number | null;
  bestPractices: number | null;
  accessibility: number | null;
  lcpMs: number | null;
  fcpMs: number | null;
  tbtMs: number | null;
  cls: number | null;
  lighthouseVersion: string;
};

/** A business in the Google Maps results for a search term. */
export type MapResult = {
  name: string; placeId: string; cid: string; rating: number | null; reviews: number | null;
  category: string; categories: number; hoursPerWeek: number | null; you: boolean;
};

/** Where the business comes up for each search term, searched from its own address. */
export type RankData = {
  lat: number; lng: number;
  /** metres the map showed across: the same for every audit, so results compare */
  span: number;
  keywords: { keyword: string; position: number | null; results: MapResult[] }[];
};

/** The main search term searched from a square of points around the address. */
export type GridPoint = { row: number; col: number; lat: number; lng: number; position: number | null; failed?: boolean; top: string[] };
export type GridData = { keyword: string; size: number; spacingM: number; span: number; lat: number; lng: number; points: GridPoint[] };

export type AuditResults = {
  /** the client's listing as Google Maps showed it when the audit ran */
  listing?: StepResult<PlaceDetails>;
  rank?: StepResult<RankData>;
  grid?: StepResult<GridData>;
  website?: StepResult<WebsiteData>;
  ai?: StepResult<AiData>;
  speed_mobile?: StepResult<SpeedData>;
  speed_desktop?: StepResult<SpeedData>;
};

export type Pillar = "profile" | "reviews" | "map" | "website" | "speed" | "ai";
export type CheckStatus = "pass" | "fail" | "na";
export type Severity = "critical" | "warning" | "minor";

export type CheckOutcome = {
  key: string;
  pillar: Pillar;
  label: string;
  status: CheckStatus;
  severity: Severity;
  /** what was measured, in plain words */
  evidence: string;
};

export type PillarScore = { pillar: Pillar; score: number | null; measured: number; total: number };
export type AuditSummary = { score: number | null; coverage: number; pillars: PillarScore[]; checks: CheckOutcome[] };
