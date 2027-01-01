// What each user added and generated, for admins. Read from the audit log (one entry per action), the AI usage
// table and the owner columns. The tools that keep no result (meta tags, review link, review replies,
// suspension check) leave one entry per run here: who, when, and the business or page. Never the text itself.
import "server-only";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, t } from "@/db";
import type { Spender } from "@/lib/gmb/tool-allowance";
import { byOwner, nameOwners, ownersFor } from "./owners";
import type { CurrentUser } from "./auth";
import { statusOf, type Status } from "./activity-status";
import { countOf, readUnit } from "./link-building/credit-plan";
import { formatMoney } from "./price";
import { owned, type Viewer } from "./scope";

export type ToolRun = "tool.meta_tags" | "tool.review_link" | "tool.review_reply" | "tool.suspension_check";

/** Notes that a signed-in teammate used a tool. Visitors of the free pages are never recorded. Never throws: the run itself matters more. */
export async function recordRun(spender: Spender, action: ToolRun, details: Record<string, string | number | null>) {
  if (!spender.member || !spender.userId) return;
  const short = Object.fromEntries(Object.entries(details).filter(([, v]) => v !== null && v !== "").map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 300) : v]));
  try { await db.insert(t.auditLog).values({ userId: spender.userId, action, details: short }); } catch (e) { console.error("[activity]", e); }
}

type D = Record<string, unknown>;
export type Kind = "Businesses" | "Audits and scans" | "Tools" | "Client reports" | "Outreach" | "Link building" | "Credits" | "Reply desk";
/** The actions shown, in plain words, with what each one usually comes to. Sign-ins, settings and team changes stay in the audit log on the Team page, except those about credits and their payments. */
const ACTIONS: Record<string, [kind: Kind, text: string, status: Status]> = {
  "gmb.client.create": ["Businesses", "Added a business", "added"], "gmb.client.delete": ["Businesses", "Deleted a business", "removed"],
  "gmb.workspace.create": ["Businesses", "Made a workspace", "added"], "gmb.workspace.delete": ["Businesses", "Deleted a workspace", "removed"], "gbp.stop_watching": ["Businesses", "Stopped watching a Google profile", "removed"],
  "gbp.connect": ["Businesses", "Connected a Google account", "added"], "gbp.invite_connected": ["Businesses", "A client connected their Google account", "added"],
  "gbp.add": ["Businesses", "Added Google profiles", "added"], "gbp.disconnect": ["Businesses", "Disconnected a Google account", "removed"],
  "gmb.audit.start": ["Audits and scans", "Ran a Business Profile audit", "started"], "gmb.audit.delete": ["Audits and scans", "Deleted a Business Profile audit", "removed"],
  "gmb.deep.start": ["Audits and scans", "Ran a deep audit", "started"], "gmb.deep.rerun": ["Audits and scans", "Ran a deep audit again", "started"], "gmb.deep.delete": ["Audits and scans", "Deleted a deep audit", "removed"],
  "gmb.grid.start": ["Audits and scans", "Ran a map rank scan", "started"], "gmb.grid.delete": ["Audits and scans", "Deleted a map rank scan", "removed"], "gmb.grid.schedule": ["Audits and scans", "Scheduled a map rank scan", "planned"],
  "site_audit.add": ["Audits and scans", "Added a website to Site audit", "added"], "site_audit.crawl": ["Audits and scans", "Crawled a website", "started"], "site_audit.remove": ["Audits and scans", "Removed a website", "removed"],
  "gmb.widget.create": ["Audits and scans", "Made an audit form", "added"], "gmb.widget.delete": ["Audits and scans", "Deleted an audit form", "removed"], "gmb.widget.lead_run": ["Audits and scans", "Ran the full audit for a request", "started"], "gmb.widget.lead_send": ["Audits and scans", "Sent a report to a request", "sent"],
  "tool.meta_tags": ["Tools", "Wrote meta tags", "done"], "tool.review_link": ["Tools", "Made a review link and QR code", "done"], "tool.review_reply": ["Tools", "Wrote a review reply", "done"], "tool.suspension_check": ["Tools", "Ran a suspension check", "done"], "gbp.review_reply": ["Tools", "Posted a review reply on Google", "posted"],
  "reviews.read": ["Tools", "Read a business's reviews", "done"], "reviews.reply": ["Tools", "Posted a review reply on Google", "posted"], "reviews.bulk_reply": ["Tools", "Posted review replies on Google", "posted"], "reviews.marked": ["Tools", "Marked a review as replied", "changed"],
  "reviews.auto_reply": ["Tools", "Autopilot answered a review on Google", "posted"], "reviews.autopilot": ["Tools", "Changed the review autopilot", "changed"], "reviews.export": ["Tools", "Downloaded reviews", "downloaded"],
  "reviews.post": ["Tools", "Scheduled a post from a review", "planned"], "reviews.post_sent": ["Tools", "A scheduled post went up on Google", "posted"],
  "posts.draft": ["Tools", "Saved a draft post", "draft"], "posts.schedule": ["Tools", "Planned a Google post", "planned"], "posts.publish": ["Tools", "Put a post on Google", "posted"], "posts.sent": ["Tools", "A planned post went up on Google", "posted"], "posts.delete": ["Tools", "Deleted a planned post", "removed"],
  "posts.approve": ["Tools", "Approved planned posts", "approved"], "posts.picture": ["Tools", "Made an AI picture for a post", "done"], "posts.plan": ["Tools", "Changed the auto posting plan", "changed"], "posts.plan_switch": ["Tools", "Switched auto posting", "changed"], "posts.fill": ["Tools", "Had the plan write its posts", "done"],
  "posts.approval": ["Tools", "Made a link for the client to approve posts", "shared"], "posts.google_delete": ["Tools", "Deleted a post from Google", "removed"],
  "rank.add": ["Tools", "Turned on rank alerts", "added"], "rank.keywords": ["Tools", "Added keywords to rank alerts", "added"], "rank.rules": ["Tools", "Changed the rank alert rules", "changed"], "rank.map_rules": ["Tools", "Changed the map scan alerts", "changed"], "rank.settings": ["Tools", "Changed a website's ranking settings", "changed"], "rank.share": ["Tools", "Made a client link for rankings", "shared"], "rank.unshare": ["Tools", "Switched off a client link for rankings", "off"], "rank.delete": ["Tools", "Deleted a website from Rank alerts", "removed"], "rank.connect": ["Tools", "Connected Search Console", "added"],
  "rank.note": ["Tools", "Added a note to a website's rankings", "added"], "rank.note_delete": ["Tools", "Deleted a note from a website's rankings", "removed"],
  "rank.slack_add": ["Tools", "Added a Slack channel to Rank alerts", "added"], "rank.slack_change": ["Tools", "Changed a Slack channel in Rank alerts", "changed"], "rank.slack_pause": ["Tools", "Paused a Slack channel in Rank alerts", "paused"], "rank.slack_resume": ["Tools", "Switched a Slack channel in Rank alerts on again", "started"], "rank.slack_delete": ["Tools", "Deleted a Slack channel from Rank alerts", "removed"],
  "asks.email": ["Tools", "Emailed a review request", "sent"], "asks.share": ["Tools", "Opened a review request in WhatsApp or messages", "shared"], "asks.add": ["Tools", "Added customers to ask for a review", "added"], "asks.remove": ["Tools", "Removed a customer from Get reviews", "removed"],
  "asks.switch": ["Tools", "Switched the review request automation", "changed"], "asks.settings": ["Tools", "Changed the review request settings", "changed"], "asks.hook": ["Tools", "Changed the address for other tools in Get reviews", "changed"],
  "account.report_brand": ["Client reports", "Changed their report branding", "changed"], "account.report_brand_reset": ["Client reports", "Reset their report branding", "changed"], "account.report_logo": ["Client reports", "Changed their report logo", "changed"], "account.report_logo_removed": ["Client reports", "Removed their report logo", "removed"], "account.report_offer": ["Client reports", "Changed the offer on their reports", "changed"],
  "account.report_use": ["Client reports", "Changed where their branding applies", "changed"], "account.report_sender": ["Client reports", "Changed the address for emails to clients", "changed"], "account.report_domain": ["Client reports", "Added a report domain", "added"], "account.report_domain_check": ["Client reports", "Checked the DNS of a report domain", "done"], "account.report_domain_removed": ["Client reports", "Removed a report domain", "removed"],
  "share.password": ["Client reports", "Set a password on a client link", "changed"], "share.password_off": ["Client reports", "Removed the password of a client link", "off"], "share.ends": ["Client reports", "Changed the last day of a client link", "changed"], "share.email": ["Client reports", "Emailed a client link", "sent"],
  "campaign.create": ["Outreach", "Made a campaign", "added"], "campaign.start": ["Outreach", "Started a campaign", "started"], "campaign.delete": ["Outreach", "Deleted a campaign", "removed"],
  "contact.create": ["Outreach", "Added a contact", "added"], "contacts.import": ["Outreach", "Imported contacts", "added"], "contacts.delete": ["Outreach", "Deleted contacts", "removed"], "list.delete": ["Outreach", "Deleted a list", "removed"],
  "deal.create": ["Outreach", "Added a deal", "added"], "deal.delete": ["Outreach", "Deleted a deal", "removed"], "template.create": ["Outreach", "Made a template", "added"], "template.delete": ["Outreach", "Deleted a template", "removed"],
  "mailbox.create": ["Outreach", "Added a mailbox", "added"], "mailbox.oauth-connect": ["Outreach", "Connected a mailbox", "added"], "mailbox.delete": ["Outreach", "Deleted a mailbox", "removed"],
  "inbox.reply": ["Outreach", "Answered a reply", "sent"], "inbox.compose": ["Outreach", "Wrote an email", "sent"], "inbox.schedule": ["Outreach", "Scheduled an email", "planned"], "suppression.add": ["Outreach", "Blocked addresses", "blocked"], "contacts.suppress": ["Outreach", "Blocked contacts", "blocked"], "suppression.remove": ["Outreach", "Unblocked addresses", "unblocked"],
  "link.create": ["Link building", "Made a link campaign", "added"], "link.submit": ["Link building", "Sent a link campaign for approval", "requested"], "link.review": ["Link building", "Started to review a link campaign", "started"], "link.approve": ["Link building", "Approved a link campaign", "approved"], "link.reject": ["Link building", "Rejected a link campaign", "declined"],
  "link.start": ["Link building", "Started a link campaign", "started"], "link.pause": ["Link building", "Paused a link campaign", "paused"], "link.resume": ["Link building", "Resumed a link campaign", "started"], "link.complete": ["Link building", "Completed a link campaign", "completed"], "link.edit": ["Link building", "Changed another user's link campaign", "changed"], "link.delete": ["Link building", "Deleted a link campaign", "removed"],
  "link.posted": ["Link building", "Published a planned link", "posted"], "link.added": ["Link building", "Added a link by hand", "added"], "link.report": ["Link building", "Made a link report", "done"],
  "link.ask_improvement": ["Link building", "Asked to improve a link campaign", "requested"], "link.ask_deletion": ["Link building", "Asked to delete a link campaign", "requested"], "link.request_approve": ["Link building", "Approved a request for a link campaign", "approved"], "link.request_reject": ["Link building", "Rejected a request for a link campaign", "declined"], "link.request_complete": ["Link building", "Completed an improvement of a link campaign", "completed"],
  "link.credits": ["Credits", "Added or removed credits", "added"], "link.credits_ask": ["Credits", "Asked for credits", "requested"], "link.credits_cancel": ["Credits", "Cancelled a request for credits", "cancelled"], "link.credits_decline": ["Credits", "Declined a request for credits", "declined"],
  "credits.buy": ["Credits", "Bought credits", "paid"], "credits.package": ["Credits", "Changed a monthly package", "changed"], "credits.refund": ["Credits", "Took credits back after a refund", "refunded"], "settings.payments": ["Credits", "Changed the Stripe connection", "changed"], "settings.creditsCard": ["Credits", "Changed the saved card", "changed"], "settings.linkCredits": ["Credits", "Changed the credit settings", "changed"],
  "saved_reply.create": ["Reply desk", "Saved a reply", "added"], "saved_reply.from_ask": ["Reply desk", "Saved a reply from Ask", "added"], "saved_reply.from_inbox": ["Reply desk", "Saved a reply from the inbox", "added"], "saved_reply.delete": ["Reply desk", "Deleted a saved reply", "removed"],
  "knowledge.create": ["Reply desk", "Added a fact", "added"], "knowledge.update": ["Reply desk", "Changed a fact", "changed"], "knowledge.delete": ["Reply desk", "Deleted a fact", "removed"],
};
export const SHOWN_ACTIONS = Object.keys(ACTIONS);
export const KINDS: Kind[] = ["Businesses", "Audits and scans", "Tools", "Client reports", "Outreach", "Link building", "Credits", "Reply desk"];

/** `auto`: nobody did it, PitchGix did by itself. */
export type ActivityItem = { auto: boolean; id: number; at: Date; userId: string | null; text: string; what: string; href: string | null };

/** An entry on the Activity page: the item apart from the rest that is known about it. */
export type ActivityEntry = ActivityItem & { kind: Kind; status: Status; item: string; facts: string[] };

const s = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const plural = (n: unknown, one: string, many: string) => (typeof n === "number" ? `${n} ${n === 1 ? one : many}` : "");

const unitOf = (d: D) => readUnit(d.unit), isAuto = (action: string, d: D) => action === "credits.buy" && d.auto === true;

/** `parts`: the item first, then what else belongs to it; empty ones are left out. */
type About = { parts: unknown[]; sep?: string; href: string | null };
const partsOf = (a: About) => a.parts.filter(Boolean).map(String), wordsOf = (a: About) => partsOf(a).join(a.sep ?? " · ");

/** What an entry is about, from its own details; an entry with only an id gets its name from `names`. */
function describe(action: string, d: D, names: Map<string, string>): About {
  const id = s(d.id), named = (x: string) => names.get(x) ?? "";
  const live = (x: string, href: string) => (names.has(x) ? href : null);
  switch (action) {
    case "gmb.client.create": return { parts: [named(id)], href: live(id, `/gmb/audit/${id}`) };
    case "gmb.audit.start": return { parts: [named(s(d.clientId))], href: live(s(d.clientId), `/gmb/audit/${s(d.clientId)}`) };
    case "gmb.deep.start": case "gmb.deep.rerun": return { parts: [named(id) || s(d.business)], href: live(id, `/gmb/deep-audit/${id}`) };
    case "gmb.grid.start": return { parts: [named(id) || s(d.business)], href: live(id, `/gmb/grid-scan/${id}`) };
    case "site_audit.add": case "site_audit.crawl": return { parts: [named(id) || s(d.domain)], href: live(id, `/gmb/site-audit/${id}`) };
    case "gmb.widget.create": return { parts: [named(id)], href: live(id, `/gmb/audit-widget/${id}`) };
    case "gmb.widget.lead_run": case "gmb.widget.lead_send": return { parts: [named(id)], href: null };
    case "gbp.add": return { parts: [plural(Array.isArray(d.locations) ? d.locations.length : null, "profile", "profiles")], href: null };
    case "gmb.workspace.create": case "gmb.workspace.delete": return { parts: [s(d.name)], href: null };
    case "gbp.review_reply": case "gbp.stop_watching": return { parts: [named(s(d.business))], href: live(s(d.business), `/gmb/businesses/${s(d.business)}`) };
    case "reviews.read": case "reviews.reply": case "reviews.bulk_reply": case "reviews.marked": case "reviews.auto_reply": case "reviews.autopilot": case "reviews.export": case "reviews.post": case "reviews.post_sent":
      return { parts: [named(s(d.business)) || (action === "reviews.export" ? "All businesses" : ""), plural(d.count, "reply", "replies"), action === "reviews.autopilot" ? (d.on ? "on" : "off") : ""], href: live(s(d.business), `/gmb/reviews/${s(d.business)}`) };
    case "rank.add": case "rank.keywords": return { parts: [s(d.site), plural(d.count, "keyword", "keywords")], sep: ", ", href: live(id, `/gmb/rank-alerts/${id}`) };
    case "rank.rules": case "rank.settings": case "rank.share": case "rank.unshare": case "rank.note": case "rank.note_delete": return { parts: [s(d.site)], href: live(id, `/gmb/rank-alerts/${id}`) };
    case "rank.delete": return { parts: [s(d.site)], href: null };
    case "rank.map_rules": return { parts: [""], href: "/gmb/rank-alerts?tab=maps" };
    case "asks.email": case "asks.share": case "asks.add": case "asks.remove": case "asks.switch": case "asks.settings": case "asks.hook":
      return { parts: [named(s(d.business)), plural(d.count, "customer", "customers"), typeof d.on === "boolean" ? (d.on ? "on" : "off") : "", s(d.channel) === "sms" ? "text message" : s(d.channel) === "whatsapp" ? "WhatsApp" : ""], href: live(s(d.business), `/gmb/get-reviews/${s(d.business)}`) };
    case "posts.draft": case "posts.schedule": case "posts.publish": case "posts.sent": case "posts.delete": case "posts.approve": case "posts.picture": case "posts.plan": case "posts.plan_switch": case "posts.fill": case "posts.approval": case "posts.google_delete":
      return { parts: [named(s(d.business)), plural(d.count, "post", "posts"), typeof d.on === "boolean" ? (d.on ? "on" : "off") : ""], href: live(s(d.business), `/gmb/posts/${s(d.business)}`) };
    case "account.report_use": return { parts: [s(d.name), s(d.name) && (d.on ? "on" : "off")], href: null };
    case "account.report_sender": return { parts: [d.on === false ? "off" : s(d.email)], href: null };
    case "share.password": case "share.password_off": case "share.ends": case "share.email": {
      const page = { audit: `/gmb/audit/report/${id}`, deep: `/gmb/deep-audit/${id}`, grid: `/gmb/grid-scan/${id}`, site: `/gmb/site-audit/${named(`project:${id}`)}`, rank: `/gmb/rank-alerts/${id}` }[s(d.kind)];
      return { parts: [named(id).replace(/^(sc-domain:|https?:\/\/)/, ""), action === "share.ends" ? s(d.day) || "no last day" : ""], href: page ? live(id, page) : null };
    }
    case "tool.meta_tags": return { parts: [s(d.url), d.keyword && `“${s(d.keyword)}”`], href: null };
    case "tool.review_link": return { parts: [s(d.business) || s(d.url)], href: null };
    case "tool.review_reply": return { parts: [s(d.business) || "Business not named", d.rating && `${s(d.rating)}-star review`], href: null };
    case "tool.suspension_check": return { parts: [s(d.business), s(d.level) && `${s(d.level)} risk`], href: null };
    case "link.credits": return { parts: [typeof d.amount === "number" ? `${d.amount > 0 ? "+" : ""}${countOf(d.amount, unitOf(d))}` : ""], href: "/credits" };
    case "link.credits_ask": case "link.credits_cancel": case "link.credits_decline": return { parts: [typeof d.amount === "number" ? countOf(d.amount, unitOf(d)) : ""], href: "/credits" };
    case "credits.package": return { parts: [s(d.name) ? `${s(d.name)}${d.renews === false ? ", cancelled" : typeof d.months === "number" ? `, given for ${plural(d.months, "month", "months")}` : ""}` : "ended"], href: "/credits" };
    case "credits.refund": return { parts: [typeof d.price === "number" && s(d.currency) ? formatMoney(d.price, s(d.currency)) : ""], href: "/credits" };
    case "credits.buy": return { parts: [s(d.package) && `${s(d.package)} package`, typeof d.amount === "number" ? countOf(d.amount, unitOf(d)) : "", typeof d.price === "number" && s(d.currency) ? formatMoney(d.price, s(d.currency)) : "", d.auto === true ? (d.package ? "renewed" : "automatic top-up") : ""], href: "/credits" };
    case "settings.payments": return { parts: [d.on ? (d.mode === "live" ? "connected, live" : "connected, test mode") : "disconnected"], href: "/credits/manage#payments" };
    case "settings.creditsCard": return { parts: [d.saved ? "card saved" : "card removed"], href: "/credits#payment" };
    case "settings.linkCredits": return { parts: ["auto" in d ? "automatic top-up" : "promos" in d ? "promo codes" : "chargeAudits" in d ? `audits use credits: ${d.chargeAudits ? "on" : "off"}` : "packages" in d ? "packages" : "freeGrid" in d ? "free grid credits" : "packs and prices"], href: "/credits" };
    case "link.create": case "link.submit": case "link.review": case "link.approve": case "link.reject": case "link.start": case "link.pause": case "link.resume": case "link.complete": case "link.edit": case "link.posted": case "link.added": case "link.report":
    case "link.ask_improvement": case "link.ask_deletion": case "link.request_approve": case "link.request_reject": case "link.request_complete":
      return { parts: [named(id) || s(d.name)], href: live(id, `/link-building/${id}`) };
    case "campaign.start": return { parts: [named(id)], href: live(id, `/campaigns/${id}`) };
    case "contacts.import": return { parts: [plural(d.created, "new contact", "new contacts")], href: null };
    case "contacts.delete": case "contacts.suppress": return { parts: [plural(d.count, "contact", "contacts")], href: null };
    case "suppression.add": return { parts: [d.emails ? plural(d.emails, "email", "emails") : "", d.domains ? plural(d.domains, "domain", "domains") : ""], sep: ", ", href: null };
    case "suppression.remove": return { parts: [Array.isArray(d.values) ? d.values.slice(0, 3).join(", ") + (d.values.length > 3 ? ` and ${d.values.length - 3} more` : "") : ""], href: null };
    case "deal.create": return { parts: [s(d.website)], href: live(id, `/deals/${id}`) };
    case "inbox.reply": case "inbox.compose": case "inbox.schedule": return { parts: [named(s(d.contactId))], href: live(s(d.contactId), `/inbox/${s(d.contactId)}`) };
    default: return { parts: [s(d.name) || s(d.email) || s(d.domain) || s(d.business) || s(d.title) || s(d.topic) || s(d.website)], href: null };
  }
}

const PROVIDERS: Record<string, string> = { gmail: "Gmail", microsoft: "Outlook", smtp: "SMTP" };
const count = (n: unknown, one: string, many: string) => (typeof n === "number" && n > 0 ? `${n.toLocaleString("en")} ${n === 1 ? one : many}` : "");

/** What else the entry itself says, for the Activity page. `by`: the name of who did it. */
function moreOf(action: string, d: D, names: Map<string, string>, by: string, tz: string): string[] {
  const from = s(d.from), whose = action.startsWith("link.") ? s(d.owner) : "", forWhom = whose || (names.get(s(d.account)) ?? "");
  const more: unknown[] = [];
  switch (action) {
    case "gmb.deep.start": more.push(count(d.searches, "search", "searches"), count(d.rivals, "competitor", "competitors")); break;
    case "gmb.grid.start": more.push(count(d.searches, "search", "searches"), d.again && "run again"); break;
    case "contacts.import": more.push(count(d.rows, "row read", "rows read")); break;
    case "campaign.start": more.push(count(d.contacts, "contact", "contacts")); break;
    case "reviews.reply": more.push(d.by === "email" && "approved from the email"); break;
    case "inbox.reply": case "inbox.compose": more.push(from && `from ${from}`); break;
    case "inbox.schedule": {
      const at = new Date(s(d.at));
      more.push(s(d.at) && !Number.isNaN(at.getTime()) && `goes out ${at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz })}`); break;
    }
    case "mailbox.create": case "mailbox.oauth-connect": more.push(PROVIDERS[s(d.provider)]); break;
    case "saved_reply.create": more.push(d.visibility === "team" ? "for the whole team" : d.visibility === "personal" && "personal"); break;
    case "link.start": more.push(count(d.credits, "credit", "credits")); break;
    case "link.delete": more.push(d.returned && `${count(d.returned, "credit", "credits")} given back`); break;
  }
  more.push(forWhom && forWhom !== by && `for ${forWhom}`);
  return more.filter(Boolean).map(String);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The current names behind the ids in these entries (deleted items have none). `accounts`: also whose credits they are about. */
async function namesFor(rows: { action: string; details: unknown }[], accounts = false): Promise<Map<string, string>> {
  const want: Record<string, Set<string>> = { client: new Set(), deep: new Set(), scan: new Set(), site: new Set(), widget: new Set(), lead: new Set(), campaign: new Set(), contact: new Set(), deal: new Set(), links: new Set(), rank: new Set(), audit: new Set(), run: new Set(), account: new Set() };
  const need: Record<string, [string, string]> = {
    "gmb.client.create": ["client", "id"], "gmb.audit.start": ["client", "clientId"], "gbp.review_reply": ["client", "business"], ...Object.fromEntries(Object.keys(ACTIONS).filter((k) => k.startsWith("reviews.") || k.startsWith("asks.") || k.startsWith("posts.")).map((k) => [k, ["client", "business"] as [string, string]])), "gmb.deep.start": ["deep", "id"], "gmb.deep.rerun": ["deep", "id"],
    "gmb.grid.start": ["scan", "id"], "site_audit.add": ["site", "id"], "site_audit.crawl": ["site", "id"], "gmb.widget.create": ["widget", "id"], "gmb.widget.lead_run": ["lead", "id"], "gmb.widget.lead_send": ["lead", "id"],
    "rank.add": ["rank", "id"], "rank.keywords": ["rank", "id"], "rank.rules": ["rank", "id"], "rank.settings": ["rank", "id"], "rank.share": ["rank", "id"], "rank.unshare": ["rank", "id"], "rank.note": ["rank", "id"], "rank.note_delete": ["rank", "id"],
    "campaign.start": ["campaign", "id"], "inbox.reply": ["contact", "contactId"], "inbox.compose": ["contact", "contactId"], "deal.create": ["deal", "id"], ...Object.fromEntries(Object.keys(ACTIONS).filter((k) => k.startsWith("link.")).map((k) => [k, ["links", "id"] as [string, string]])),
  };
  const shared: Record<string, string> = { audit: "audit", deep: "deep", grid: "scan", site: "run", rank: "rank" };
  for (const r of rows) {
    const n = r.action.startsWith("share.") ? [shared[s((r.details as D | null)?.kind)] ?? "client", "id"] : need[r.action], id = n && s((r.details as D | null)?.[n[1]]);
    if (id && UUID.test(id)) want[n[0]].add(id);
    const account = accounts && s((r.details as D | null)?.account);
    if (account && UUID.test(account)) want.account.add(account);
  }
  const pick = async (key: string, run: (ids: string[]) => Promise<{ id: string; name: string | null }[]>) => (want[key].size ? run([...want[key]]) : []);
  const found = await Promise.all([
    pick("client", (ids) => db.select({ id: t.gmbClients.id, name: t.gmbClients.name }).from(t.gmbClients).where(inArray(t.gmbClients.id, ids))),
    pick("deep", (ids) => db.select({ id: t.gmbDeepAudits.id, name: sql<string>`coalesce(nullif(${t.gmbDeepAudits.name}, ''), (select c.name from ${t.gmbClients} c where c.id = ${t.gmbDeepAudits.clientId}))` }).from(t.gmbDeepAudits).where(inArray(t.gmbDeepAudits.id, ids))),
    pick("audit", (ids) => db.select({ id: t.gmbAudits.id, name: t.gmbClients.name }).from(t.gmbAudits).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbAudits.clientId)).where(inArray(t.gmbAudits.id, ids))),
    // a crawl opens on the page of its website, so that id comes along
    pick("run", async (ids) => (await db.select({ id: t.siteRuns.id, project: t.siteProjects.id, name: t.siteProjects.domain }).from(t.siteRuns).innerJoin(t.siteProjects, eq(t.siteProjects.id, t.siteRuns.projectId)).where(inArray(t.siteRuns.id, ids)))
      .flatMap((x) => [{ id: x.id, name: x.name }, { id: `project:${x.id}`, name: x.project }])),
    pick("scan", (ids) => db.select({ id: t.gridScans.id, name: sql<string>`${t.gridScans.config}->'business'->>'name'` }).from(t.gridScans).where(inArray(t.gridScans.id, ids))),
    pick("site", (ids) => db.select({ id: t.siteProjects.id, name: t.siteProjects.domain }).from(t.siteProjects).where(inArray(t.siteProjects.id, ids))),
    pick("widget", (ids) => db.select({ id: t.auditWidgets.id, name: t.auditWidgets.name }).from(t.auditWidgets).where(inArray(t.auditWidgets.id, ids))),
    pick("lead", (ids) => db.select({ id: t.auditRequests.id, name: sql<string>`${t.auditRequests.business}->>'name'` }).from(t.auditRequests).where(inArray(t.auditRequests.id, ids))),
    pick("campaign", (ids) => db.select({ id: t.campaigns.id, name: t.campaigns.name }).from(t.campaigns).where(inArray(t.campaigns.id, ids))),
    pick("contact", (ids) => db.select({ id: t.contacts.id, name: t.contacts.email }).from(t.contacts).where(inArray(t.contacts.id, ids))),
    pick("deal", (ids) => db.select({ id: t.deals.id, name: t.deals.website }).from(t.deals).where(inArray(t.deals.id, ids))),
    pick("rank", (ids) => db.select({ id: t.rankTrackers.id, name: t.rankTrackers.property }).from(t.rankTrackers).where(inArray(t.rankTrackers.id, ids))),
    pick("links", (ids) => db.select({ id: t.linkCampaigns.id, name: t.linkCampaigns.name }).from(t.linkCampaigns).where(inArray(t.linkCampaigns.id, ids))),
    pick("account", (ids) => db.select({ id: t.creditAccounts.id, name: t.users.name }).from(t.creditAccounts).innerJoin(t.users, eq(t.users.id, t.creditAccounts.userId)).where(inArray(t.creditAccounts.id, ids))),
  ]);
  return new Map(found.flat().map((x) => [x.id, x.name ?? ""]));
}

/**
 * One page of entries, newest first. Admins only: a member gets null. `before` is the id the page starts after, so
 * the oldest page is as quick as the newest; `next` is that id for the page that follows, if there is one.
 */
export async function listActivity(viewer: CurrentUser, o: { by: unknown; start?: "mine" | "all"; kind?: string; actions?: string[]; limit: number; before?: number; tz?: string }) {
  if (viewer.role !== "admin") return null;
  const actions = o.actions ?? SHOWN_ACTIONS.filter((a) => !o.kind || ACTIONS[a][0] === o.kind);
  const owners = (await ownersFor(viewer, o.by, o.start ?? "all"))!;
  const found = await db.select().from(t.auditLog)
    .where(and(inArray(t.auditLog.action, actions), byOwner(viewer, owners, t.auditLog.userId), o.before ? lt(t.auditLog.id, o.before) : undefined))
    .orderBy(desc(t.auditLog.id)).limit(o.limit + 1);
  const rows = found.slice(0, o.limit);
  const [names] = await Promise.all([namesFor(rows, true), nameOwners(owners, rows.map((r) => r.userId))]);
  const items: ActivityEntry[] = rows.map((r) => {
    const d = (r.details ?? {}) as D, [kind, text, usual] = ACTIONS[r.action], a = describe(r.action, d, names), [first = "", ...rest] = partsOf(a), auto = isAuto(r.action, d) || r.action === "credits.refund"; // Stripe reports a refund: nobody here made it
    const status = statusOf(r.action, usual, d), said = status === "on" || status === "off" ? ["on", "off"] : [];
    const more = moreOf(r.action, d, names, r.userId ? owners.nameOf(r.userId) : "", o.tz ?? "UTC");
    if (auto && r.userId) more.push(`for ${owners.nameOf(r.userId)}`);
    const item = first && !said.includes(first) ? first : r.action === "inbox.schedule" ? s(d.to) : s(d.name);
    return { auto, id: r.id, at: r.createdAt, userId: r.userId, text, what: wordsOf(a), href: a.href, kind, status, item, facts: [...rest.filter((x) => !said.includes(x)), ...more] };
  });
  return { owners, items, next: found.length > o.limit ? rows[rows.length - 1].id : null };
}

/** The viewer's own entries of a list (an admin: everyone's). Used by the main dashboard. */
const workOf = (viewer: Viewer, since?: Date) => and(inArray(t.auditLog.action, SHOWN_ACTIONS), owned(viewer, t.auditLog.userId), since ? gte(t.auditLog.createdAt, since) : undefined);

/** The newest entries, with who did each. */
export async function recentWork(viewer: Viewer, limit: number): Promise<(ActivityItem & { userName: string | null })[]> {
  const rows = await db.select({ l: t.auditLog, userName: t.users.name }).from(t.auditLog).leftJoin(t.users, eq(t.users.id, t.auditLog.userId))
    .where(workOf(viewer)).orderBy(desc(t.auditLog.id)).limit(limit);
  const names = await namesFor(rows.map((r) => r.l));
  return rows.map(({ l, userName }) => { const a = describe(l.action, (l.details ?? {}) as D, names); return { auto: isAuto(l.action, (l.details ?? {}) as D), id: l.id, at: l.createdAt, userId: l.userId, userName, text: ACTIONS[l.action]?.[1] ?? l.action, what: wordsOf(a), href: a.href }; });
}

/** Entries per day, oldest first, with days cut in the workspace time zone. */
export async function workPerDay(viewer: Viewer, days: number, tz: string): Promise<{ day: string; value: number }[]> {
  // one day more than asked, so the first day is whole in every time zone
  const r = await db.execute<{ day: string; value: number }>(sql`
    SELECT to_char(d.day, 'DD Mon') AS day, coalesce(w.n, 0)::int AS value
    FROM generate_series((now() AT TIME ZONE ${tz})::date - ${days - 1}::int, (now() AT TIME ZONE ${tz})::date, interval '1 day') AS d(day)
    LEFT JOIN (SELECT (${t.auditLog.createdAt} AT TIME ZONE ${tz})::date AS day, count(*) AS n FROM ${t.auditLog}
      WHERE ${workOf(viewer, new Date(Date.now() - (days + 1) * 86_400_000))} GROUP BY 1) w ON w.day = d.day::date
    ORDER BY d.day`);
  return r.rows;
}

/** Admins: the users who did the most since a day. */
export async function workPerUser(since: Date, limit: number): Promise<{ id: string; name: string; n: number; last: Date | null }[]> {
  const done = db.select({ userId: t.auditLog.userId, n: sql<number>`count(*)::int`.as("n"), last: sql<Date | null>`max(${t.auditLog.createdAt})`.mapWith(t.auditLog.createdAt).as("last") })
    .from(t.auditLog).where(and(inArray(t.auditLog.action, SHOWN_ACTIONS), gte(t.auditLog.createdAt, since))).groupBy(t.auditLog.userId).as("done");
  return db.select({ id: t.users.id, name: t.users.name, n: done.n, last: done.last }).from(done).innerJoin(t.users, eq(t.users.id, done.userId))
    .where(eq(t.users.active, true)).orderBy(desc(done.n), t.users.name).limit(limit);
}
