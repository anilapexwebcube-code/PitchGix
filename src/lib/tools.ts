// The tools a team can be given. Safe to import from client components (no server code).
import type { IconName } from "@/components/icons";

export type ToolKey = "outreach" | "link_building" | "gmb_review_reply" | "gmb_review_link" | "gmb_meta_tags" | "gmb_audit" | "gmb_grid_scan" | "gmb_suspension_check" | "gmb_deep_audit" | "gmb_audit_widget" | "gmb_site_audit" | "gmb_reviews" | "gmb_get_reviews" | "gmb_posts" | "gmb_rank_alerts";
export type ToolGroup = "Outreach" | "GMB";

export type Tool = {
  key: ToolKey;
  label: string;
  group: ToolGroup;
  description: string;
  href: string;
  icon: IconName;
  /** "live" works today; the others show a placeholder page until they are built. */
  status: "live" | "building" | "planned";
};

export const TOOLS: Tool[] = [
  {
    key: "outreach", label: "Sales Engagement", group: "Outreach", href: "/sales", icon: "campaigns", status: "live",
    description: "Dashboard, campaigns, contacts, lists, templates, inbox, writing emails (Compose), Reply Desk, deals, mailboxes, do-not-contact and the browser extension.",
  },
  {
    key: "link_building", label: "Link Building", group: "Outreach", href: "/link-building", icon: "link", status: "live",
    description: "Plan a client's citations and blog links month by month, send the plan to an admin to approve, and follow every published link: page checks, proof and CSV reports.",
  },
  {
    key: "gmb_reviews", label: "Reviews", group: "GMB", href: "/gmb/reviews", icon: "reviews", status: "live",
    description: "Every business's Google reviews in one inbox: write and post replies, let the autopilot answer new ones, use templates, and turn a good review into a post.",
  },
  {
    key: "gmb_get_reviews", label: "Get reviews", group: "GMB", href: "/gmb/get-reviews", icon: "megaphone", status: "live",
    description: "Ask a business's customers for a Google review: automatic emails after the job with one reminder, WhatsApp and text messages, a request page and a QR code. See which reviews likely came from it.",
  },
  {
    key: "gmb_posts", label: "Posts calendar", group: "GMB", href: "/gmb/posts", icon: "calendar", status: "live",
    description: "Plan a business's Google posts on a calendar: write them yourself or with AI, let a plan write the next 4 weeks, send the month to the client to approve, and see what is on Google.",
  },
  {
    key: "gmb_review_reply", label: "AI review replies", group: "GMB", href: "/gmb/review-replies", icon: "star", status: "live",
    description: "Fetch a business's Google reviews or paste one, see what went wrong and what they liked, and get a reply to edit. Reviews about injury, money or legal action are flagged.",
  },
  {
    key: "gmb_review_link", label: "Review link and QR code", group: "GMB", href: "/gmb/review-link", icon: "qr", status: "live",
    description: "A link that opens a business's Google review form, plus a QR code to print.",
  },
  {
    key: "gmb_meta_tags", label: "AI meta tag generator", group: "GMB", href: "/gmb/meta-tags", icon: "tag", status: "live",
    description: "Read a webpage and generate search-ready title and description options within Google's length limits.",
  },
  {
    key: "gmb_audit", label: "Business Profile audit", group: "GMB", href: "/gmb/audit", icon: "audit", status: "live",
    description: "Profile, reviews, website, speed and AI-access checks for a client, the fix steps for the team, and a before / after report to share.",
  },
  {
    key: "gmb_grid_scan", label: "Map rank grid scan", group: "GMB", href: "/gmb/grid-scan", icon: "pin", status: "live",
    description: "A business's Google Maps rank from every point around it, next to its competitors. Run it once or on a schedule, and share the report with the client.",
  },
  {
    key: "gmb_rank_alerts", label: "Rank alerts", group: "GMB", href: "/gmb/rank-alerts", icon: "bell", status: "live",
    description: "Know when a Google ranking moves: daily positions from Search Console, one message a day by email, Slack or in the app, the whole website against last month and last year, searches within reach, and map scans next to web positions.",
  },
  {
    key: "gmb_deep_audit", label: "Deep GBP audit", group: "GMB", href: "/gmb/deep-audit", icon: "layers", status: "live",
    description: "A full audit against nearby competitors: a rank grid for up to five keywords, share of the map pack, a head-to-head with the rivals you pick, review and category gaps, and a fix plan with the points each fix adds.",
  },
  {
    key: "gmb_audit_widget", label: "Audit widget", group: "GMB", href: "/gmb/audit-widget", icon: "code", status: "live",
    description: "A free audit form for your own website: visitors pick their business and get a short report, and every request reaches you as a lead.",
  },
  {
    key: "gmb_site_audit", label: "Site audit", group: "GMB", href: "/gmb/site-audit", icon: "globe", status: "live",
    description: "Crawl a client's website the way a search engine does: every page, every technical and on-page issue with the evidence, a health score, nine grades and a fix plan you can share.",
  },
  {
    key: "gmb_suspension_check", label: "Suspension check", group: "GMB", href: "/gmb/suspension-check", icon: "shieldAlert", status: "live",
    description: "Check a Google Business Profile against Google's suspension rules: a risk score, a verdict for each rule, and the fix and appeal steps.",
  },
];

export const TOOL_KEYS = TOOLS.map((x) => x.key);
export const ALL_TOOLS: ToolKey[] = [...TOOL_KEYS];
export const isToolKey = (k: string): k is ToolKey => (TOOL_KEYS as string[]).includes(k);
export const toolOf = (k: ToolKey) => TOOLS.find((x) => x.key === k)!;
export const GMB_TOOLS = TOOLS.filter((x) => x.group === "GMB");

/** The Businesses hub (/gmb/businesses) opens for anyone with one of these: it brings their work together. */
export const BUSINESS_TOOLS: ToolKey[] = ["gmb_audit", "gmb_grid_scan", "gmb_deep_audit", "gmb_reviews", "gmb_get_reviews", "gmb_posts"];
export const hasBusinesses = (tools: readonly ToolKey[]) => BUSINESS_TOOLS.some((k) => tools.includes(k));

/** Where a user lands: the main dashboard, or the "no tools yet" page. */
export const homeFor = (tools: readonly ToolKey[]): string => (tools.length ? "/" : "/welcome");
