// Shapes of the site audit: a project (one website), its runs (crawls) and the pages each run read.

export type SiteSettings = {
  businessName: string;
  city: string;
  region: string;
  /** most pages one crawl reads: 100 quick look, 500 standard, 1500 deep (20 to 2000 in settings) */
  maxPages: number;
  /** the set-up step a person stopped at; "" = set-up finished */
  setupStep: "" | "business" | "data" | "depth" | "review";
  /** Search Console and Analytics, when a Google account is linked */
  google?: GoogleChoice;
  /** searches to check rankings for (paid data); empty = the top Search Console searches */
  keywords?: string[];
};
/** A Google account linked to a project for Search Console and Analytics, and which property of each to read. */
export type GoogleChoice = { linkId: string; gscSite: string; gaProperty: string; gaName: string };

export const DEFAULT_SETTINGS: SiteSettings = { businessName: "", city: "", region: "", maxPages: 500, setupStep: "business" };

export type RunStatus = "queued" | "discovering" | "reading" | "analysing" | "done" | "failed";
export const RUNNING: RunStatus[] = ["queued", "discovering", "reading", "analysing"];

/** What one crawled address gave back. Pages not read (robots, redirects, errors) keep only the first part. */
export type PageData = {
  status: number | null; // null = no answer
  error?: string;
  redirectTo?: string;
  hops?: number; // redirects followed from this address before a page answered (only for addresses we linked to)
  blocked?: boolean; // robots.txt says Google may not fetch it
  responseMs?: number;
  bytes?: number;
  contentType?: string;
  xRobots?: string;
  // read from the HTML
  title?: string | null;
  titleCount?: number;
  metaDescription?: string | null;
  robotsMeta?: string;
  canonical?: string | null; // as written
  canonicalUrl?: string | null; // resolved
  lang?: string;
  viewport?: boolean;
  og?: boolean;
  headings?: number[];
  h1s?: string[];
  h2s?: string[];
  emptyHeadings?: number;
  skippedHeading?: { from: number; to: number } | null;
  imgCount?: number;
  imgMissingAlt?: number;
  imgMissingSize?: number;
  images?: string[];
  out?: string[]; // internal pages it links to (normalised)
  outAnchors?: Record<string, { anchor: string; nofollow: boolean }>;
  linksOutExternal?: number;
  nofollowInternal?: number;
  mixedHostLinks?: number;
  trackingLinks?: number;
  mixedContent?: number;
  structuredData?: string[];
  words?: number;
  sentences?: number;
  avgSentence?: number;
  longSentPct?: number;
  readingGrade?: number | null;
  listItems?: number;
  modified?: string | null;
  jsShell?: boolean;
  textHash?: string;
  sig?: number[]; // min-hash of the page text, for near duplicates
};

export type Severity = "critical" | "high" | "medium" | "low";
export type Tier = "confirmed" | "appearance" | "hygiene" | "disputed";
export type Category = "crawl" | "structure" | "onpage" | "content" | "speed" | "security" | "ai";

export type FindingUrl = { url: string; hash: string; detail?: Record<string, string | number> };
export type Finding = {
  code: string;
  count: number; // affected pages (or 1 for a site-wide finding)
  urls: FindingUrl[]; // up to 200
  ignored?: number; // occurrences hidden by an ignore rule
};

export type CategoryGrade = { key: Category | "visibility"; score: number | null; checks: number; pages: number; note?: string };

/** The rest of what a run measured, outside the page list. */
export type RunExtras = {
  startUrl?: string;
  resolvedFrom?: string; // the address typed, when it redirected elsewhere
  robots?: { status: number | null; found: boolean; sitemaps: string[]; error?: string };
  sitemap?: { files: number; urls: number; badFiles: number; badLastmod: number; mixedHosts: boolean; error?: string };
  security?: { https: boolean; httpRedirects: boolean | null; certDaysLeft: number | null; headers: Record<string, boolean>; error?: string };
  ai?: { open: number; total: number; blocked: string[]; llmsTxt: boolean } | { error: string };
  speed?: { performance: number; lcp: number | null; cls: number | null; tbt: number | null; ttfb: number | null; field: boolean } | { error: string } | { skipped: true };
  internalLinks?: { total: number; median: number; orphans: number; nofollowed: number };
  brokenImages?: { url: string; page: string; status: number | null }[];
  /** Search Console, last 28 days against the 28 before (Google's data runs about three days behind) */
  gsc?: GscData | { error: string };
  /** Google Analytics 4, last 28 days */
  ga?: GaData | { error: string };
  /** Whether ChatGPT names the business when asked as a customer would (run on request, not on every crawl) */
  aiMentions?: AiMentions | { error: string };
  /** Paid data: backlinks and who ranks for the business's searches (only when a provider is set up) */
  market?: MarketData | { error: string };
};

export type GscRow = { key: string; clicks: number; impressions: number; ctr: number; position: number };
export type GscData = {
  site: string; from: string; to: string;
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  before: { clicks: number; impressions: number; ctr: number; position: number };
  queries: (GscRow & { prevPosition: number | null })[];
  pages: GscRow[];
  /** pages Google showed at least once in 90 days (url → impressions) */
  shown90: Record<string, number>;
  /** searches where two or more of the site's pages are shown */
  cannibal: { query: string; impressions: number; pages: { url: string; impressions: number; position: number }[] }[];
  /** URL Inspection results for a handful of key pages */
  inspected: { url: string; verdict: string; coverage: string; googleCanonical: string; userCanonical: string; lastCrawl: string }[];
};
export type GaData = {
  property: string; name: string; from: string; to: string;
  totals: { sessions: number; users: number; engaged: number; conversions: number };
  before: { sessions: number; users: number };
  channels: { name: string; sessions: number }[];
  landing: { path: string; sessions: number; engagementRate: number }[];
};
export type AiMentions = {
  at: string; model: string;
  questions: { q: string; mentioned: boolean; position: number | null; named: string[] }[];
};
export type MarketData = {
  provider: string; at: string;
  backlinks?: { backlinks: number; referringDomains: number; rank: number | null; broken: number; top: { domain: string; rank: number | null; backlinks: number }[] };
  serp?: { keyword: string; location: string; ownRank: number | null; top: { rank: number; domain: string; url: string; title: string }[] }[];
};

export type RunSummary = {
  pages200: number;
  errorsPages: number; // pages with a critical or high (confirmed) finding
  warningPages: number;
  indexable: number;
  broken: number;
  orphans: number;
  h1Problems: number;
  avgWords: number;
  avgResponse: number;
  grades: CategoryGrade[];
  headline: string;
};

export type RunDelta = {
  prevRunId: string;
  prevScore: number | null;
  prevFinishedAt: string;
  fixedByCode: Record<string, number>;
  newByCode: Record<string, number>;
  newKeys: string[]; // "code|hash"
};
