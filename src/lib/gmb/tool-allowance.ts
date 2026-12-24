// Allowances for the free GMB tools' API routes, which also work without an account.
// Every call there costs money (OpenAI, Google Places) or Google's patience with this server's address
// (the keyless Maps reads the audit and the grid scan depend on), so each route limits itself three ways:
// per teammate, per visitor network, and per day for all visitors together.
import "server-only";
import { clientIp, getCurrentUser } from "@/lib/auth";
import { sign } from "@/lib/crypto";
import { consumeRateLimit, type Limit } from "@/lib/rate-limit";
import type { ToolKey } from "@/lib/tools";
import { ToolRequestError } from "@/lib/gmb/tool-request";

export type Spender = { userId: string | null; member: boolean };

export type Allowance = {
  /** a signed-in teammate who has any of these tools gets the member allowance */
  tools: ToolKey[];
  /** key prefix in auth_attempts */
  name: string;
  member: Limit;
  /** per visitor network (IP address) */
  visitor: Limit;
  /** all visitors together, per day; teammates are not counted */
  visitorsPerDay: number;
  memberMessage: string;
  visitorMessage: string;
};

const DAY = 24 * 60;
const every15 = (max: number): Limit => ({ max, windowMin: 15, lockMin: 15 });

/** Every free tool's allowance in one place. One review link takes about 3 calls (find, confirm, test). */
export const ALLOWANCES = {
  /** OpenAI: analyse a review and draft the reply */
  reviewReply: {
    tools: ["gmb_review_reply"], name: "review-reply", member: every15(120), visitor: every15(10), visitorsPerDay: 300,
    memberMessage: "You’ve written 120 replies in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "This free tool writes up to 10 replies every 15 minutes from your network. Please try again later.",
  },
  /** Google Place Details with reviews (billed as Enterprise + Atmosphere) */
  reviewFetch: {
    tools: ["gmb_review_reply"], name: "review-fetch", member: every15(60), visitor: every15(10), visitorsPerDay: 200,
    memberMessage: "You’ve fetched reviews 60 times in 15 minutes. Wait a few minutes, or paste the review text instead.",
    visitorMessage: "This free tool fetches reviews up to 10 times every 15 minutes from your network. Paste the review text instead, or try again later.",
  },
  /** Google Places Text Search or Place Details, or the public Maps page when there is no key */
  placeSearch: {
    tools: ["gmb_review_link", "gmb_review_reply", "gmb_suspension_check", "link_building"], name: "place-search", member: every15(150), visitor: every15(30), visitorsPerDay: 600,
    memberMessage: "You’ve searched for businesses 150 times in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "This free tool allows up to 30 business searches every 15 minutes from your network. Please try again later.",
  },
  /** Suggestions while a business name is typed (the public Maps search, no key; answers are cached for 10 minutes) */
  placeSuggest: {
    tools: ["gmb_review_link", "gmb_review_reply", "gmb_suspension_check", "link_building"], name: "place-suggest", member: every15(300), visitor: every15(40), visitorsPerDay: 1500,
    memberMessage: "Suggestions are paused for a few minutes. Press the search button instead.",
    visitorMessage: "Suggestions are paused for a few minutes. Press the search button instead.",
  },
  /** Opens a Google Maps link or a review link from this server to see where it leads */
  mapsLink: {
    tools: ["gmb_review_link", "gmb_review_reply", "gmb_suspension_check", "link_building"], name: "maps-link", member: every15(150), visitor: every15(30), visitorsPerDay: 600,
    memberMessage: "You’ve checked 150 Maps links in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "This free tool checks up to 30 Maps links every 15 minutes from your network. Please try again later.",
  },
  /** Reads a web page and asks OpenAI for title and description options */
  metaTags: {
    tools: ["gmb_meta_tags"], name: "meta-tags", member: every15(60), visitor: every15(5), visitorsPerDay: 200,
    memberMessage: "You’ve generated meta tags 60 times in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "This free tool allows up to 5 generations every 15 minutes from your network. Please try again later.",
  },
  /** About four keyless Google Maps reads, one website read, and Place Details with reviews when a key is set */
  suspensionCheck: {
    tools: ["gmb_suspension_check"], name: "suspension-check", member: every15(40), visitor: every15(5), visitorsPerDay: 150,
    memberMessage: "You’ve run 40 suspension checks in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "This free tool checks up to 5 listings every 15 minutes from your network. Please try again later.",
  },
  /** One PDF (headless Chrome) or Word file of a suspension check already made */
  suspensionDownload: {
    tools: ["gmb_suspension_check"], name: "suspension-download", member: every15(60), visitor: every15(10), visitorsPerDay: 300,
    memberMessage: "You’ve downloaded 60 reports in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "This free tool makes up to 10 downloads every 15 minutes from your network. Please try again later.",
  },
  /** Audit widget: reading the picked business and the competitors near it (keyless Google Maps searches) */
  widgetLookup: {
    tools: ["gmb_audit_widget"], name: "widget-lookup", member: every15(120), visitor: every15(20), visitorsPerDay: 1500,
    memberMessage: "You’ve looked up 120 businesses in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "Too many lookups from your network. Please wait a few minutes and try again.",
  },
  /** Audit widget: search term ideas (OpenAI when it is set up) */
  widgetIdeas: {
    tools: ["gmb_audit_widget"], name: "widget-ideas", member: every15(60), visitor: every15(8), visitorsPerDay: 400,
    memberMessage: "Ideas are paused for a few minutes. Type your own search terms instead.",
    visitorMessage: "Ideas are paused for a few minutes. Type your own search terms instead.",
  },
  /** Audit widget: a request (it starts an audit and sends emails) */
  widgetRequest: {
    tools: ["gmb_audit_widget"], name: "widget-request", member: every15(30), visitor: { max: 10, windowMin: DAY, lockMin: 60 }, visitorsPerDay: 1000,
    memberMessage: "You’ve sent 30 requests in 15 minutes. Wait a few minutes and try again.",
    visitorMessage: "We already have several requests from your network today. Please try again tomorrow.",
  },
} satisfies Record<string, Allowance>;

export const DAILY_LIMIT_MESSAGE =
  "This free tool has reached its limit for today. Please try again tomorrow, or sign in to PitchGix if you have an account.";

/** Spends one use of the allowance, or throws a ToolRequestError (429) when it is used up. */
export async function spendAllowance(o: Allowance): Promise<Spender> {
  const user = await getCurrentUser().catch(() => null);
  if (user && o.tools.some((tool) => user.tools.includes(tool))) {
    if (!(await consumeRateLimit(`${o.name}:user:${user.id}`, o.member))) throw new ToolRequestError(o.memberMessage, 429);
    return { userId: user.id, member: true };
  }
  const ip = await clientIp();
  if (!ip) throw new ToolRequestError("We couldn’t identify your network address. Please try again later.", 503);
  // The network address is stored only as a keyed hash.
  if (!(await consumeRateLimit(`${o.name}:${sign(ip, `${o.name}-limit`)}`, o.visitor))) throw new ToolRequestError(o.visitorMessage, 429);
  if (!(await consumeRateLimit(`${o.name}:all-visitors`, { max: o.visitorsPerDay, windowMin: DAY, lockMin: DAY }))) {
    throw new ToolRequestError(DAILY_LIMIT_MESSAGE, 429);
  }
  return { userId: user?.id ?? null, member: false };
}
