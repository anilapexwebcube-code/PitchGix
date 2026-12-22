// Shapes of the site audit: a project (one website), its runs (crawls) and the pages each run read.

export type SiteSettings = {
  businessName: string;
  city: string;
  region: string;
  /** most pages one crawl reads: 100 quick look, 500 standard, 1500 deep (20 to 2000 in settings) */
  maxPages: number;
  /** the set-up step a person stopped at; "" = set-up finished */
  setupStep: "" | "business" | "depth" | "review";
};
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
