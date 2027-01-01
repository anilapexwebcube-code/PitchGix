// The pages of PitchGix the assistant can point to, for everything it does not do itself. Same names as the side menu.
import { ADMIN_MENU, CREDITS_ITEM, GMB_BUSINESSES, GMB_TOOL_ITEMS, HOME, LINK_MENU, OUTREACH_MENU, SUPPORT } from "../menu";
import { BUSINESS_TOOLS, type ToolKey } from "../tools";

/** `tools`: one of these opens it; empty: everyone. `words`: other ways to ask for it. */
export type Page = { href: string; label: string; what: string; tools: ToolKey[]; admin?: boolean; words?: RegExp };

const WHAT: Record<string, [what: string, words?: RegExp]> = {
  "/sales": ["the numbers of your outreach emails", /\bsales (dashboard|numbers)\b/],
  "/inbox": ["read and answer email", /\binbox\b|\bread (my )?e?mails?\b/],
  "/tracking": ["who opened your emails", /\b(email|open) tracking\b|\bwho opened\b/],
  "/campaigns": ["email campaigns and their follow-ups", /\b(email|outreach|sales|cold)[ -](campaign|sequence)s?\b|\bfollow[ -]?ups?\b/],
  "/contacts": ["add, import and find contacts", /\bcontacts?\b|\bleads?\b/],
  "/lists": ["lists of contacts", /\b(contact |mailing )?lists\b/],
  "/templates": ["email templates", /\btemplates?\b/],
  "/reply-desk": ["answers to client messages from other channels", /\breply desk\b|\bget replies\b/],
  "/deals": ["link deals, prices and payments", /\bdeals?\b|\bpipeline\b/],
  "/mailboxes": ["the mailboxes that send your email", /\bmail ?box(es)?\b|\bconnect (my )?(gmail|outlook|email)\b/],
  "/suppression": ["people who must not be emailed", /\bdo[ -]not[ -]contact\b|\bblock(ed)? (list|contacts?|emails?)\b|\bunsubscribed?\b/],
  "/link-building": ["plan and follow link campaigns", /\blink (building|campaigns?)\b/],
  "/link-building/links": ["every link that was published", /\b(my|published|live) links\b/],
  "/gmb/businesses": ["your businesses", /\b(my|all|add|new|the) (a |new )?(business(es)?|clients?)\b/],
  "/gmb/birdeye": ["all businesses next to each other", /\bbird'?s?[ -]?eye\b/],
  "/gmb/businesses/google": ["connect Google Business Profile accounts", /\bbusiness accounts?\b|\bconnect\b.*\b(google|profile|gbp|gmb)\b/],
  "/gmb/audit": ["a Business Profile audit you fill in by hand", /\b(business )?profile audit\b/],
  "/gmb/audit-widget": ["an audit form for your own website", /\b(audit )?widget\b/],
  "/gmb/get-reviews": ["ask customers for a review by email, text message or QR code", /\b(get|ask for|request|collect|more) (google |more |customer )*reviews?\b|\breview requests?\b/],
  "/gmb/rank-alerts": ["daily positions in Google Search and alerts", /\brank(ing)? alerts?\b|\bsearch console\b|\balerts?\b/],
  "/gmb/reviews": ["every Google review in one inbox", /\breviews?( inbox)?\b/],
  "/gmb/posts": ["the calendar of Google posts", /\bposts? calendar\b|\bcalendar\b/],
  "/gmb/grid-scan": ["map rank scans and their schedules", /\b(grid|map|rank) scans?\b/],
  "/gmb/deep-audit": ["full audits against nearby competitors", /\bdeep (gbp )?audits?\b/],
  "/gmb/site-audit": ["website crawls", /\b(site|website) (audit|crawl)s?\b/],
  "/gmb/suspension-check": ["a listing checked against Google's suspension rules", /\bsuspension\b/],
  "/gmb/review-link": ["a review link and a QR code to print", /\breview link\b|\bqr code\b/],
  "/gmb/meta-tags": ["title and description options for a web page", /\bmeta tags?\b/],
  "/gmb/review-replies": ["a reply to one review", /\breview repl(y|ies)\b/],
  "/credits": ["credits, packages and purchases", /\b(buy|get|more|my) (more )?credits?\b|\bpackages?\b/],
  "/support": ["ask the team for help", /\bsupport\b|\bticket\b/],
  "/users": ["every user's account", /\busers\b/],
  "/activity": ["who did what", /\bactivity\b|\baudit log\b/],
  "/team": ["teams and the tools they can use", /\bteams?\b|\binvite\b|\bpermissions?\b/],
  "/appearance": ["colours, names and logo", /\bappearance\b|\bbrand colou?rs?\b|\blogo\b/],
  "/settings": ["workspace settings and keys", /\bsettings\b|\bapi keys?\b/],
};
const page = (href: string, label: string, tools: ToolKey[], admin = false): Page => ({ href, label, what: WHAT[href]?.[0] ?? label.toLowerCase(), words: WHAT[href]?.[1], tools, ...(admin && { admin }) });

export const PAGES: Page[] = [
  page(HOME.href, HOME.label, []),
  ...OUTREACH_MENU.map((x) => page(x.href, x.label, ["outreach"])),
  ...LINK_MENU.map((x) => page(x.href, x.label, ["link_building"])),
  ...GMB_BUSINESSES.map((x) => page(x.href, x.label, BUSINESS_TOOLS)),
  ...GMB_TOOL_ITEMS.map((x) => page(x.href, x.label, [x.tool as ToolKey])),
  page(CREDITS_ITEM.href, CREDITS_ITEM.label, ["link_building", "gmb_audit", "gmb_deep_audit", "gmb_grid_scan"]),
  page(SUPPORT.href, SUPPORT.label, []),
  { href: "/account", label: "Profile and security", what: "your password, two-step sign-in and notifications", tools: [], words: /\b(my )?(password|profile and security|notifications?)\b|\btwo[ -]step\b|\b2fa\b/ },
  { href: "/extension", label: "Browser extension", what: "the PitchGix extension for your browser", tools: [], words: /\bextension\b/ },
  { href: "/help", label: "Help and guides", what: "how each tool works", tools: [], words: /\bhelp\b|\bguides?\b|\btutorials?\b/ },
  ...ADMIN_MENU.filter((x) => x.href !== CREDITS_ITEM.href).map((x) => page(x.href, x.label, [], true)),
];
export const PAGE_KEYS = PAGES.map((p) => p.href);
export const canOpen = (p: Page, u: { role: string; tools: readonly ToolKey[] }) => (!p.admin || u.role === "admin") && (!p.tools.length || p.tools.some((k) => u.tools.includes(k)));

/** The page a text names, by its own name or other words for it; the longest match is the most exact. At most one. */
export function pagesIn(text: string): string[] {
  const low = text.toLowerCase().replace(/’/g, "'"), size = (p: Page) => Math.max(low.includes(p.label.toLowerCase()) ? p.label.length : 0, low.match(p.words ?? /$^/)?.[0].length ?? 0);
  const best = PAGES.map((p) => ({ href: p.href, n: size(p) })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
  return best ? [best.href] : [];
}
