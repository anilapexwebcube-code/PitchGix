// What each user added and generated, for admins. Read from the audit log (one entry per action), the AI usage
// table and the owner columns. The tools that keep no result (meta tags, review link, review replies,
// suspension check) leave one entry per run here: who, when, and the business or page. Never the text itself.
import "server-only";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, t } from "@/db";
import type { Spender } from "@/lib/gmb/tool-allowance";
import { byOwner, nameOwners, ownersFor } from "./owners";
import type { CurrentUser } from "./auth";
import { owned, type Viewer } from "./scope";

export type ToolRun = "tool.meta_tags" | "tool.review_link" | "tool.review_reply" | "tool.suspension_check";

/** Notes that a signed-in teammate used a tool. Visitors of the free pages are never recorded. Never throws: the run itself matters more. */
export async function recordRun(spender: Spender, action: ToolRun, details: Record<string, string | number | null>) {
  if (!spender.member || !spender.userId) return;
  const short = Object.fromEntries(Object.entries(details).filter(([, v]) => v !== null && v !== "").map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 300) : v]));
  try { await db.insert(t.auditLog).values({ userId: spender.userId, action, details: short }); } catch (e) { console.error("[activity]", e); }
}

type D = Record<string, unknown>;
type Kind = "Businesses" | "Audits and scans" | "Tools" | "Client reports" | "Outreach" | "Link building" | "Reply desk";
/** The actions shown, in plain words. Sign-ins, settings and team changes stay in the audit log on the Team page. */
const ACTIONS: Record<string, [kind: Kind, text: string]> = {
  "gmb.client.create": ["Businesses", "Added a business"], "gmb.client.delete": ["Businesses", "Deleted a business"],
  "gmb.workspace.create": ["Businesses", "Made a workspace"], "gmb.workspace.delete": ["Businesses", "Deleted a workspace"], "gbp.stop_watching": ["Businesses", "Stopped watching a Google profile"],
  "gbp.connect": ["Businesses", "Connected a Google account"], "gbp.invite_connected": ["Businesses", "A client connected their Google account"],
  "gbp.add": ["Businesses", "Added Google profiles"], "gbp.disconnect": ["Businesses", "Disconnected a Google account"],
  "gmb.audit.start": ["Audits and scans", "Ran a Business Profile audit"], "gmb.audit.delete": ["Audits and scans", "Deleted a Business Profile audit"],
  "gmb.deep.start": ["Audits and scans", "Ran a deep audit"], "gmb.deep.rerun": ["Audits and scans", "Ran a deep audit again"], "gmb.deep.delete": ["Audits and scans", "Deleted a deep audit"],
  "gmb.grid.start": ["Audits and scans", "Ran a map rank scan"], "gmb.grid.delete": ["Audits and scans", "Deleted a map rank scan"], "gmb.grid.schedule": ["Audits and scans", "Scheduled a map rank scan"],
  "site_audit.add": ["Audits and scans", "Added a website to Site audit"], "site_audit.crawl": ["Audits and scans", "Crawled a website"], "site_audit.remove": ["Audits and scans", "Removed a website"],
  "gmb.widget.create": ["Audits and scans", "Made an audit form"], "gmb.widget.delete": ["Audits and scans", "Deleted an audit form"], "gmb.widget.lead_run": ["Audits and scans", "Ran the full audit for a request"], "gmb.widget.lead_send": ["Audits and scans", "Sent a report to a request"],
  "tool.meta_tags": ["Tools", "Wrote meta tags"], "tool.review_link": ["Tools", "Made a review link and QR code"], "tool.review_reply": ["Tools", "Wrote a review reply"], "tool.suspension_check": ["Tools", "Ran a suspension check"], "gbp.review_reply": ["Tools", "Posted a review reply on Google"],
  "reviews.read": ["Tools", "Read a business's reviews"], "reviews.reply": ["Tools", "Posted a review reply on Google"], "reviews.bulk_reply": ["Tools", "Posted review replies on Google"], "reviews.marked": ["Tools", "Marked a review as replied"],
  "reviews.auto_reply": ["Tools", "Autopilot answered a review on Google"], "reviews.autopilot": ["Tools", "Changed the review autopilot"], "reviews.export": ["Tools", "Downloaded reviews"],
  "reviews.post": ["Tools", "Scheduled a post from a review"], "reviews.post_sent": ["Tools", "A scheduled post went up on Google"],
  "posts.draft": ["Tools", "Saved a draft post"], "posts.schedule": ["Tools", "Planned a Google post"], "posts.publish": ["Tools", "Put a post on Google"], "posts.sent": ["Tools", "A planned post went up on Google"], "posts.delete": ["Tools", "Deleted a planned post"],
  "posts.approve": ["Tools", "Approved planned posts"], "posts.picture": ["Tools", "Made an AI picture for a post"], "posts.plan": ["Tools", "Changed the auto posting plan"], "posts.plan_switch": ["Tools", "Switched auto posting"], "posts.fill": ["Tools", "Had the plan write its posts"],
  "posts.approval": ["Tools", "Made a link for the client to approve posts"], "posts.google_delete": ["Tools", "Deleted a post from Google"],
  "rank.add": ["Tools", "Turned on rank alerts"], "rank.keywords": ["Tools", "Added keywords to rank alerts"], "rank.rules": ["Tools", "Changed the rank alert rules"], "rank.map_rules": ["Tools", "Changed the map scan alerts"], "rank.settings": ["Tools", "Changed a website's ranking settings"], "rank.share": ["Tools", "Made a client link for rankings"], "rank.unshare": ["Tools", "Switched off a client link for rankings"], "rank.delete": ["Tools", "Deleted a website from Rank alerts"], "rank.connect": ["Tools", "Connected Search Console"],
  "rank.note": ["Tools", "Added a note to a website's rankings"], "rank.note_delete": ["Tools", "Deleted a note from a website's rankings"],
  "rank.slack_add": ["Tools", "Added a Slack channel to Rank alerts"], "rank.slack_change": ["Tools", "Changed a Slack channel in Rank alerts"], "rank.slack_pause": ["Tools", "Paused a Slack channel in Rank alerts"], "rank.slack_resume": ["Tools", "Switched a Slack channel in Rank alerts on again"], "rank.slack_delete": ["Tools", "Deleted a Slack channel from Rank alerts"],
  "asks.email": ["Tools", "Emailed a review request"], "asks.share": ["Tools", "Opened a review request in WhatsApp or messages"], "asks.add": ["Tools", "Added customers to ask for a review"], "asks.remove": ["Tools", "Removed a customer from Get reviews"],
  "asks.switch": ["Tools", "Switched the review request automation"], "asks.settings": ["Tools", "Changed the review request settings"], "asks.hook": ["Tools", "Changed the address for other tools in Get reviews"],
  "account.report_brand": ["Client reports", "Changed their report branding"], "account.report_brand_reset": ["Client reports", "Reset their report branding"], "account.report_logo": ["Client reports", "Changed their report logo"], "account.report_logo_removed": ["Client reports", "Removed their report logo"], "account.report_offer": ["Client reports", "Changed the offer on their reports"],
  "account.report_use": ["Client reports", "Changed where their branding applies"], "account.report_sender": ["Client reports", "Changed the address for emails to clients"], "account.report_domain": ["Client reports", "Added a report domain"], "account.report_domain_check": ["Client reports", "Checked the DNS of a report domain"], "account.report_domain_removed": ["Client reports", "Removed a report domain"],
  "share.password": ["Client reports", "Set a password on a client link"], "share.password_off": ["Client reports", "Removed the password of a client link"], "share.ends": ["Client reports", "Changed the last day of a client link"], "share.email": ["Client reports", "Emailed a client link"],
  "campaign.create": ["Outreach", "Made a campaign"], "campaign.start": ["Outreach", "Started a campaign"], "campaign.delete": ["Outreach", "Deleted a campaign"],
  "contact.create": ["Outreach", "Added a contact"], "contacts.import": ["Outreach", "Imported contacts"], "contacts.delete": ["Outreach", "Deleted contacts"], "list.delete": ["Outreach", "Deleted a list"],
  "deal.create": ["Outreach", "Added a deal"], "deal.delete": ["Outreach", "Deleted a deal"], "template.create": ["Outreach", "Made a template"], "template.delete": ["Outreach", "Deleted a template"],
  "mailbox.create": ["Outreach", "Added a mailbox"], "mailbox.oauth-connect": ["Outreach", "Connected a mailbox"], "mailbox.delete": ["Outreach", "Deleted a mailbox"],
  "inbox.reply": ["Outreach", "Answered a reply"], "inbox.compose": ["Outreach", "Wrote an email"], "inbox.schedule": ["Outreach", "Scheduled an email"], "suppression.add": ["Outreach", "Blocked addresses"], "contacts.suppress": ["Outreach", "Blocked contacts"], "suppression.remove": ["Outreach", "Unblocked addresses"],
  "link.create": ["Link building", "Made a link campaign"], "link.submit": ["Link building", "Sent a link campaign for approval"], "link.review": ["Link building", "Started to review a link campaign"], "link.approve": ["Link building", "Approved a link campaign"], "link.reject": ["Link building", "Rejected a link campaign"],
  "link.start": ["Link building", "Started a link campaign"], "link.pause": ["Link building", "Paused a link campaign"], "link.resume": ["Link building", "Resumed a link campaign"], "link.complete": ["Link building", "Completed a link campaign"], "link.edit": ["Link building", "Changed another user's link campaign"], "link.delete": ["Link building", "Deleted a link campaign"],
  "link.posted": ["Link building", "Published a planned link"], "link.added": ["Link building", "Added a link by hand"], "link.report": ["Link building", "Made a link report"], "link.credits": ["Link building", "Changed the link credits"],
  "link.ask_improvement": ["Link building", "Asked to improve a link campaign"], "link.ask_deletion": ["Link building", "Asked to delete a link campaign"], "link.request_approve": ["Link building", "Approved a request for a link campaign"], "link.request_reject": ["Link building", "Rejected a request for a link campaign"], "link.request_complete": ["Link building", "Completed an improvement of a link campaign"],
  "saved_reply.create": ["Reply desk", "Saved a reply"], "saved_reply.from_ask": ["Reply desk", "Saved a reply from Ask"], "saved_reply.from_inbox": ["Reply desk", "Saved a reply from the inbox"], "saved_reply.delete": ["Reply desk", "Deleted a saved reply"],
  "knowledge.create": ["Reply desk", "Added a fact"], "knowledge.update": ["Reply desk", "Changed a fact"], "knowledge.delete": ["Reply desk", "Deleted a fact"],
};
export const SHOWN_ACTIONS = Object.keys(ACTIONS);
export const KINDS: Kind[] = ["Businesses", "Audits and scans", "Tools", "Client reports", "Outreach", "Link building", "Reply desk"];

export type ActivityItem = { id: number; at: Date; userId: string | null; text: string; what: string; href: string | null };

const s = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const plural = (n: unknown, one: string, many: string) => (typeof n === "number" ? `${n} ${n === 1 ? one : many}` : "");

/** What an entry is about, from its own details; an entry with only an id gets its name from `names`. */
function describe(action: string, d: D, names: Map<string, string>): { what: string; href: string | null } {
  const id = s(d.id), named = (x: string) => names.get(x) ?? "";
  const live = (x: string, href: string) => (names.has(x) ? href : null);
  switch (action) {
    case "gmb.client.create": return { what: named(id), href: live(id, `/gmb/audit/${id}`) };
    case "gmb.audit.start": return { what: named(s(d.clientId)), href: live(s(d.clientId), `/gmb/audit/${s(d.clientId)}`) };
    case "gmb.deep.start": case "gmb.deep.rerun": return { what: named(id) || s(d.business), href: live(id, `/gmb/deep-audit/${id}`) };
    case "gmb.grid.start": return { what: named(id) || s(d.business), href: live(id, `/gmb/grid-scan/${id}`) };
    case "site_audit.add": case "site_audit.crawl": return { what: named(id) || s(d.domain), href: live(id, `/gmb/site-audit/${id}`) };
    case "gmb.widget.create": return { what: named(id), href: live(id, `/gmb/audit-widget/${id}`) };
    case "gmb.widget.lead_run": case "gmb.widget.lead_send": return { what: named(id), href: null };
    case "gbp.add": return { what: plural(Array.isArray(d.locations) ? d.locations.length : null, "profile", "profiles"), href: null };
    case "gmb.workspace.create": case "gmb.workspace.delete": return { what: s(d.name), href: null };
    case "gbp.review_reply": case "gbp.stop_watching": return { what: named(s(d.business)), href: live(s(d.business), `/gmb/businesses/${s(d.business)}`) };
    case "reviews.read": case "reviews.reply": case "reviews.bulk_reply": case "reviews.marked": case "reviews.auto_reply": case "reviews.autopilot": case "reviews.export": case "reviews.post": case "reviews.post_sent":
      return { what: [named(s(d.business)) || (action === "reviews.export" ? "All businesses" : ""), plural(d.count, "reply", "replies"), action === "reviews.autopilot" ? (d.on ? "on" : "off") : ""].filter(Boolean).join(" · "), href: live(s(d.business), `/gmb/reviews/${s(d.business)}`) };
    case "rank.add": case "rank.keywords": return { what: [s(d.site), plural(d.count, "keyword", "keywords")].filter(Boolean).join(", "), href: live(id, `/gmb/rank-alerts/${id}`) };
    case "rank.rules": case "rank.settings": case "rank.share": case "rank.unshare": case "rank.note": case "rank.note_delete": return { what: s(d.site), href: live(id, `/gmb/rank-alerts/${id}`) };
    case "rank.delete": return { what: s(d.site), href: null };
    case "rank.map_rules": return { what: "", href: "/gmb/rank-alerts?tab=maps" };
    case "asks.email": case "asks.share": case "asks.add": case "asks.remove": case "asks.switch": case "asks.settings": case "asks.hook":
      return { what: [named(s(d.business)), plural(d.count, "customer", "customers"), typeof d.on === "boolean" ? (d.on ? "on" : "off") : "", s(d.channel) === "sms" ? "text message" : s(d.channel) === "whatsapp" ? "WhatsApp" : ""].filter(Boolean).join(" · "), href: live(s(d.business), `/gmb/get-reviews/${s(d.business)}`) };
    case "posts.draft": case "posts.schedule": case "posts.publish": case "posts.sent": case "posts.delete": case "posts.approve": case "posts.picture": case "posts.plan": case "posts.plan_switch": case "posts.fill": case "posts.approval": case "posts.google_delete":
      return { what: [named(s(d.business)), plural(d.count, "post", "posts"), typeof d.on === "boolean" ? (d.on ? "on" : "off") : ""].filter(Boolean).join(" · "), href: live(s(d.business), `/gmb/posts/${s(d.business)}`) };
    case "account.report_use": return { what: s(d.name) && `${s(d.name)} · ${d.on ? "on" : "off"}`, href: null };
    case "account.report_sender": return { what: d.on === false ? "off" : s(d.email), href: null };
    case "share.password": case "share.password_off": case "share.ends": case "share.email": {
      const page = { audit: `/gmb/audit/report/${id}`, deep: `/gmb/deep-audit/${id}`, grid: `/gmb/grid-scan/${id}`, site: `/gmb/site-audit/${named(`project:${id}`)}`, rank: `/gmb/rank-alerts/${id}` }[s(d.kind)];
      return { what: [named(id).replace(/^(sc-domain:|https?:\/\/)/, ""), action === "share.ends" ? s(d.day) || "no last day" : ""].filter(Boolean).join(" · "), href: page ? live(id, page) : null };
    }
    case "tool.meta_tags": return { what: [s(d.url), d.keyword && `“${s(d.keyword)}”`].filter(Boolean).join(" · "), href: null };
    case "tool.review_link": return { what: s(d.business) || s(d.url), href: null };
    case "tool.review_reply": return { what: [s(d.business) || "Business not named", d.rating && `${s(d.rating)}-star review`].filter(Boolean).join(" · "), href: null };
    case "tool.suspension_check": return { what: [s(d.business), s(d.level) && `${s(d.level)} risk`].filter(Boolean).join(" · "), href: null };
    case "link.credits": return { what: typeof d.amount === "number" ? `${d.amount > 0 ? "+" : ""}${d.amount.toLocaleString("en")}` : "", href: null };
    case "link.create": case "link.submit": case "link.review": case "link.approve": case "link.reject": case "link.start": case "link.pause": case "link.resume": case "link.complete": case "link.edit": case "link.posted": case "link.added": case "link.report":
    case "link.ask_improvement": case "link.ask_deletion": case "link.request_approve": case "link.request_reject": case "link.request_complete":
      return { what: named(id) || s(d.name), href: live(id, `/link-building/${id}`) };
    case "campaign.start": return { what: named(id), href: live(id, `/campaigns/${id}`) };
    case "contacts.import": return { what: plural(d.created, "new contact", "new contacts"), href: null };
    case "contacts.delete": case "contacts.suppress": return { what: plural(d.count, "contact", "contacts"), href: null };
    case "suppression.add": return { what: [d.emails ? plural(d.emails, "email", "emails") : "", d.domains ? plural(d.domains, "domain", "domains") : ""].filter(Boolean).join(", "), href: null };
    case "suppression.remove": return { what: Array.isArray(d.values) ? d.values.slice(0, 3).join(", ") + (d.values.length > 3 ? ` and ${d.values.length - 3} more` : "") : "", href: null };
    case "deal.create": return { what: s(d.website), href: live(id, `/deals/${id}`) };
    case "inbox.reply": case "inbox.compose": case "inbox.schedule": return { what: named(s(d.contactId)), href: live(s(d.contactId), `/inbox/${s(d.contactId)}`) };
    default: return { what: s(d.name) || s(d.email) || s(d.domain) || s(d.business) || s(d.title) || s(d.topic) || s(d.website), href: null };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The current names behind the ids in these entries (deleted items have none). */
async function namesFor(rows: { action: string; details: unknown }[]): Promise<Map<string, string>> {
  const want: Record<string, Set<string>> = { client: new Set(), deep: new Set(), scan: new Set(), site: new Set(), widget: new Set(), lead: new Set(), campaign: new Set(), contact: new Set(), deal: new Set(), links: new Set(), rank: new Set(), audit: new Set(), run: new Set() };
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
  ]);
  return new Map(found.flat().map((x) => [x.id, x.name ?? ""]));
}

/**
 * One page of entries, newest first. Admins only: a member gets null. `before` is the id the page starts after, so
 * the oldest page is as quick as the newest; `next` is that id for the page that follows, if there is one.
 */
export async function listActivity(viewer: CurrentUser, o: { by: unknown; start?: "mine" | "all"; kind?: string; actions?: string[]; limit: number; before?: number }) {
  if (viewer.role !== "admin") return null;
  const actions = o.actions ?? SHOWN_ACTIONS.filter((a) => !o.kind || ACTIONS[a][0] === o.kind);
  const owners = (await ownersFor(viewer, o.by, o.start ?? "all"))!;
  const found = await db.select().from(t.auditLog)
    .where(and(inArray(t.auditLog.action, actions), byOwner(viewer, owners, t.auditLog.userId), o.before ? lt(t.auditLog.id, o.before) : undefined))
    .orderBy(desc(t.auditLog.id)).limit(o.limit + 1);
  const rows = found.slice(0, o.limit);
  const [names] = await Promise.all([namesFor(rows), nameOwners(owners, rows.map((r) => r.userId))]);
  const items: ActivityItem[] = rows.map((r) => ({ id: r.id, at: r.createdAt, userId: r.userId, text: ACTIONS[r.action]?.[1] ?? r.action, ...describe(r.action, (r.details ?? {}) as D, names) }));
  return { owners, items, next: found.length > o.limit ? rows[rows.length - 1].id : null };
}

/** The viewer's own entries of a list (an admin: everyone's). Used by the main dashboard. */
const workOf = (viewer: Viewer, since?: Date) => and(inArray(t.auditLog.action, SHOWN_ACTIONS), owned(viewer, t.auditLog.userId), since ? gte(t.auditLog.createdAt, since) : undefined);

/** The newest entries, with who did each. */
export async function recentWork(viewer: Viewer, limit: number): Promise<(ActivityItem & { userName: string | null })[]> {
  const rows = await db.select({ l: t.auditLog, userName: t.users.name }).from(t.auditLog).leftJoin(t.users, eq(t.users.id, t.auditLog.userId))
    .where(workOf(viewer)).orderBy(desc(t.auditLog.id)).limit(limit);
  const names = await namesFor(rows.map((r) => r.l));
  return rows.map(({ l, userName }) => ({ id: l.id, at: l.createdAt, userId: l.userId, userName, text: ACTIONS[l.action]?.[1] ?? l.action, ...describe(l.action, (l.details ?? {}) as D, names) }));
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
