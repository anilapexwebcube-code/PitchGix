// Everything one user has, for the admins' user page: every kind of data in the database, each read the same way
// (name, note, state, date, link), counted, searched and paged. Admins only.
//
// The SQL pieces below are constants written here, never text from a request. Data under a business (reviews,
// posts, customers...) belongs to the user the business belongs to, as everywhere else (see lib/scope.ts).
// Secrets (passwords, tokens, sign-in keys) are never read.
import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { IconName } from "@/components/icons";
import type { CurrentUser } from "@/lib/auth";
import { blockedBy } from "@/lib/suppression";
import { SHOWN_ACTIONS } from "@/lib/activity";

export type DataGroup = "Businesses and reviews" | "Audits and scans" | "Outreach" | "Reply desk" | "Link building" | "Account";

type Kind = {
  group: DataGroup; one: string; many: string; icon: IconName;
  /** tables, with the rows as x */
  from: string | SQL;
  /** the column that holds the user, or a whole condition with $U where the user's id goes */
  own: string;
  where?: string;
  name: string; note?: string; state?: string; at: string;
  /** columns the search looks in */
  find: string[];
  /** where a row opens: {id} is the row, {ref} the value of `ref` */
  href?: string; ref?: string;
  /** the tool that lists the same rows */
  list?: string;
  /** sort the user's own rows, instead of walking everyone's by date until enough of theirs turn up */
  sort?: true;
  /** the row ids are numbers, or text */
  id?: "bigint" | "text";
};

const ofBusiness = (table: string) => `${table} x JOIN gmb_clients g ON g.id = x.client_id`;
const words = (json: string) => `(SELECT string_agg(k, ', ') FROM jsonb_array_elements_text(${json}) k)`;
const G = "g.created_by";
const BRAND_PART = "CASE split_part(x.id, ':', 2) WHEN 'user' THEN 'Name, website and colour' WHEN 'logo' THEN 'Logo' WHEN 'offer' THEN 'Offer' WHEN 'domain' THEN 'Report domain' ELSE 'Where the branding applies' END";
/** "1,000 grid credits" */
const CREDITS = "to_char(x.amount, 'FM999,999,999') || CASE x.unit WHEN 'audit' THEN ' audit' WHEN 'grid' THEN ' grid' ELSE ' link building' END || CASE WHEN x.amount = 1 THEN ' credit' ELSE ' credits' END";

const KINDS = {
  // ---------- businesses and reviews ----------
  businesses: { group: "Businesses and reviews", one: "business", many: "businesses", icon: "building", from: "gmb_clients x", own: "x.created_by", name: "x.name", note: "concat_ws(' · ', nullif(x.city, ''), nullif(x.website, ''))", at: "x.created_at", find: ["x.name", "x.city", "x.website"], href: "/gmb/businesses/{id}", list: "/gmb/businesses" },
  workspaces: { group: "Businesses and reviews", one: "workspace", many: "workspaces", icon: "folder", from: "gmb_workspaces x", own: "x.owner_id", name: "x.name", note: "(SELECT count(*) || ' businesses' FROM gmb_workspace_items i WHERE i.workspace_id = x.id)", at: "x.created_at", find: ["x.name"], href: "/gmb/businesses?ws={id}&by={user}" },
  google: { group: "Businesses and reviews", one: "Google account", many: "Google accounts", icon: "store", from: "gbp_connections x", own: "x.owner_id", name: "x.google_email", note: "CASE WHEN x.invited THEN 'Connected by a client' END", state: "CASE WHEN x.last_error IS NULL THEN 'connected' ELSE 'error' END", at: "x.created_at", find: ["x.google_email"], href: "/gmb/businesses/google" },
  profiles: { group: "Businesses and reviews", one: "Google profile", many: "Google profiles", icon: "store", from: "gbp_locations x", own: "x.owner_id", where: "x.removed_at IS NULL", name: "x.title", at: "x.created_at", find: ["x.title"], ref: "x.client_id", href: "/gmb/businesses/{ref}" },
  alerts: { group: "Businesses and reviews", one: "Google alert", many: "Google alerts", icon: "bell", from: ofBusiness("gbp_alerts"), own: G, name: "x.title", note: "concat_ws(' · ', g.name, nullif(x.detail, ''))", at: "x.created_at", find: ["x.title", "g.name"], href: "/gmb/birdeye?tab=alerts&by={user}" },
  savedFilters: { group: "Businesses and reviews", one: "saved Birdeye filter", many: "saved Birdeye filters", icon: "search", from: "(SELECT b.user_id, b.updated_at, f->>'id' AS id, f->>'name' AS name FROM birdeye_filters b, jsonb_array_elements(b.filters) f) x", own: "x.user_id", name: "x.name", at: "x.updated_at", find: ["x.name"], href: "/gmb/birdeye?by={user}", id: "text" },
  reviews: { group: "Businesses and reviews", one: "review", many: "reviews", icon: "reviews", from: `${ofBusiness("gmb_reviews")} JOIN gmb_review_inboxes i ON i.client_id = x.client_id AND i.source = x.source`, own: G, name: "coalesce(nullif(x.reviewer, ''), 'A Google user') || ' · ' || x.stars || CASE WHEN x.stars = 1 THEN ' star' ELSE ' stars' END", note: "concat_ws(' · ', g.name, nullif(left(x.comment, 160), ''))", state: "CASE WHEN x.deleted_at IS NOT NULL THEN 'deleted' WHEN x.reply = '' THEN 'to answer' ELSE 'answered' END", at: "coalesce(x.reviewed_at, x.first_seen_at)", find: ["x.reviewer", "x.comment", "g.name"], ref: "x.client_id", href: "/gmb/reviews/{ref}", list: "/gmb/reviews" },
  drafts: { group: "Businesses and reviews", one: "written review reply", many: "written review replies", icon: "reply", from: `${ofBusiness("gmb_review_drafts")} JOIN gmb_reviews r ON r.id = x.review_id`, own: G, name: "'Reply to ' || coalesce(nullif(r.reviewer, ''), 'a Google user')", note: "g.name", state: "x.status", at: "x.created_at", find: ["r.reviewer", "g.name"], ref: "x.client_id", href: "/gmb/reviews/{ref}" },
  replyTemplates: { group: "Businesses and reviews", one: "review reply template", many: "review reply templates", icon: "templates", from: ofBusiness("gmb_reply_templates"), own: G, name: "x.name", note: "concat_ws(' · ', g.name, left(x.text, 120))", at: "x.created_at", find: ["x.name", "x.text", "g.name"], ref: "x.client_id", href: "/gmb/reviews/{ref}" },
  posts: { group: "Businesses and reviews", one: "Google post", many: "Google posts", icon: "calendar", from: ofBusiness("gmb_posts"), own: G, name: "coalesce(nullif(left(x.text, 110), ''), 'A post without text')", note: "g.name", state: "x.status", at: "x.created_at", find: ["x.text", "g.name"], ref: "x.client_id", href: "/gmb/posts/{ref}", list: "/gmb/posts" },
  postPlans: { group: "Businesses and reviews", one: "auto posting plan", many: "auto posting plans", icon: "clock", from: `(SELECT *, client_id AS id FROM gmb_post_plans WHERE saved) x JOIN gmb_clients g ON g.id = x.client_id`, own: G, name: "g.name", note: "nullif(x.last_error, '')", state: "CASE WHEN x.enabled THEN 'active' ELSE 'off' END", at: "x.created_at", find: ["g.name"], ref: "x.client_id", href: "/gmb/posts/{ref}" },
  pictures: { group: "Businesses and reviews", one: "picture", many: "pictures", icon: "image", from: ofBusiness("gmb_photos"), own: G, name: "CASE x.source WHEN 'ai' THEN 'AI picture' ELSE 'Uploaded picture' END", note: "g.name || ' · ' || round(x.bytes / 1024.0) || ' KB'", at: "x.created_at", find: ["g.name"], ref: "x.client_id", href: "/gmb/posts/{ref}" },
  approvals: { group: "Businesses and reviews", one: "client approval link", many: "client approval links", icon: "share", from: ofBusiness("gmb_post_approvals"), own: G, name: "g.name", note: "concat_ws(' · ', x.month, nullif(x.email, ''))", state: "CASE WHEN x.off_at IS NOT NULL THEN 'off' WHEN x.finished_at IS NOT NULL THEN 'finished' WHEN x.opened_at IS NOT NULL THEN 'opened' ELSE 'sent' END", at: "x.created_at", find: ["g.name", "x.email"], ref: "x.client_id", href: "/gmb/posts/{ref}" },
  askSettings: { group: "Businesses and reviews", one: "review request setup", many: "review request setups", icon: "settings", from: `(SELECT *, client_id AS id FROM gmb_review_asks) x JOIN gmb_clients g ON g.id = x.client_id`, own: G, name: "g.name", note: "nullif(x.last_error, '')", state: "CASE WHEN x.enabled THEN 'active' ELSE 'off' END", at: "x.created_at", find: ["g.name"], ref: "x.client_id", href: "/gmb/get-reviews/{ref}" },
  customers: { group: "Businesses and reviews", one: "customer to ask", many: "customers to ask", icon: "contacts", from: ofBusiness("gmb_review_customers"), own: G, name: "coalesce(nullif(x.name, ''), nullif(x.email, ''), x.phone)", note: "concat_ws(' · ', g.name, nullif(x.email, ''), nullif(x.phone, ''))", state: "x.status", at: "x.created_at", find: ["x.name", "x.email", "x.phone", "g.name"], ref: "x.client_id", href: "/gmb/get-reviews/{ref}", list: "/gmb/get-reviews" },
  requests: { group: "Businesses and reviews", one: "review request", many: "review requests", icon: "megaphone", from: ofBusiness("gmb_review_requests"), own: G, name: "coalesce(nullif(x.name, ''), nullif(x.email, ''), x.phone)", note: "concat_ws(' · ', g.name, x.channel, CASE WHEN x.reminder THEN 'reminder' END)", state: "x.status", at: "x.created_at", find: ["x.name", "x.email", "g.name"], ref: "x.client_id", href: "/gmb/get-reviews/{ref}" },
  notes: { group: "Businesses and reviews", one: "private note", many: "private notes", icon: "megaphone", from: ofBusiness("gmb_review_notes"), own: G, name: "coalesce(nullif(x.name, ''), 'A customer')", note: "concat_ws(' · ', g.name, left(x.note, 140))", state: "CASE WHEN x.read_at IS NULL THEN 'unread' ELSE 'read' END", at: "x.created_at", find: ["x.name", "x.note", "g.name"], ref: "x.client_id", href: "/gmb/get-reviews/{ref}" },

  // ---------- audits and scans ----------
  audits: { group: "Audits and scans", one: "profile audit", many: "profile audits", icon: "audit", from: ofBusiness("gmb_audits"), own: G, name: "g.name", note: "'Score ' || x.score", state: "x.status", at: "x.created_at", find: ["g.name"], href: "/gmb/audit/report/{id}", list: "/gmb/audit" },
  deep: { group: "Audits and scans", one: "deep audit", many: "deep audits", icon: "layers", from: ofBusiness("gmb_deep_audits"), own: "x.created_by", name: "coalesce(nullif(x.name, ''), g.name)", note: "CASE WHEN x.name <> '' THEN g.name END", state: "CASE WHEN x.finished_at IS NULL THEN 'running' ELSE 'done' END", at: "x.created_at", find: ["x.name", "g.name"], href: "/gmb/deep-audit/{id}", list: "/gmb/deep-audit" },
  scans: { group: "Audits and scans", one: "map scan", many: "map scans", icon: "pin", from: "grid_scans x", own: "x.created_by", name: "x.config->'business'->>'name'", note: words("x.config->'keywords'"), state: "x.status", at: "x.created_at", find: ["x.config->'business'->>'name'", "(x.config->'keywords')::text"], href: "/gmb/grid-scan/{id}", list: "/gmb/grid-scan" },
  schedules: { group: "Audits and scans", one: "scheduled map scan", many: "scheduled map scans", icon: "clock", from: "grid_schedules x", own: "x.created_by", name: "x.config->'business'->>'name'", note: words("x.config->'keywords'"), state: "CASE WHEN x.active THEN 'active' ELSE 'paused' END", at: "x.created_at", find: ["x.config->'business'->>'name'"], href: "/gmb/grid-scan?tab=scheduled&by={user}", list: "/gmb/grid-scan?tab=scheduled" },
  sites: { group: "Audits and scans", one: "website", many: "websites", icon: "globe", from: "site_projects x", own: "x.created_by", name: "x.domain", at: "x.created_at", find: ["x.domain"], href: "/gmb/site-audit/{id}", list: "/gmb/site-audit" },
  crawls: { group: "Audits and scans", one: "website crawl", many: "website crawls", icon: "globe", from: "site_runs x JOIN site_projects p ON p.id = x.project_id", own: "p.created_by", name: "p.domain", note: "concat_ws(' · ', x.pages_crawled || ' pages', 'health ' || x.score)", state: "x.status", at: "x.created_at", find: ["p.domain"], ref: "x.project_id", href: "/gmb/site-audit/{ref}" },
  siteAccounts: { group: "Audits and scans", one: "Search Console account", many: "Search Console accounts", icon: "search", from: "google_links x", own: "x.owner_id", name: "x.email", state: "CASE WHEN x.last_error IS NULL THEN 'connected' ELSE 'error' END", at: "x.created_at", find: ["x.email"] },
  rankSites: { group: "Audits and scans", one: "website with rank alerts", many: "websites with rank alerts", icon: "bell", from: "rank_trackers x", own: "x.owner_id", name: "regexp_replace(x.property, '^(sc-domain:|https?://)', '')", note: "(SELECT count(*) FROM rank_keywords k WHERE k.tracker_id = x.id) || ' keywords'", state: "CASE WHEN x.error = '' THEN 'active' ELSE 'error' END", at: "x.created_at", find: ["x.property"], href: "/gmb/rank-alerts/{id}", list: "/gmb/rank-alerts" },
  rankAlerts: { group: "Audits and scans", one: "rank alert", many: "rank alerts", icon: "bell", from: "rank_alerts x", own: "x.owner_id", name: "x.keyword", note: "concat_ws(' · ', x.about, x.text)", state: "CASE WHEN x.read_at IS NULL THEN 'unread' ELSE 'read' END", at: "x.created_at", find: ["x.keyword", "x.about"], href: "/gmb/rank-alerts?tab=alerts&by={user}", list: "/gmb/rank-alerts?tab=alerts" },
  rankNotes: { group: "Audits and scans", one: "ranking note", many: "ranking notes", icon: "bell", from: "rank_notes x JOIN rank_trackers r ON r.id = x.tracker_id", own: "r.owner_id", name: "x.text", note: "regexp_replace(r.property, '^(sc-domain:|https?://)', '') || ' · ' || to_char(x.day, 'DD Mon YYYY')", at: "x.created_at", find: ["x.text", "r.property"], ref: "r.id", href: "/gmb/rank-alerts/{ref}?tab=overview" },
  // never the webhook address: whoever has it can write in that channel
  rankSlack: { group: "Audits and scans", one: "Slack channel for rank alerts", many: "Slack channels for rank alerts", icon: "send", from: "rank_slack x", own: "x.owner_id", name: "x.name", note: "concat_ws(' · ', CASE WHEN jsonb_typeof(x.trackers) = 'array' THEN jsonb_array_length(x.trackers) || CASE WHEN jsonb_array_length(x.trackers) = 1 THEN ' website' ELSE ' websites' END ELSE 'all websites' END, nullif(x.error, ''))", state: "CASE WHEN x.paused THEN 'paused' WHEN x.error <> '' THEN 'error' ELSE 'active' END", at: "x.created_at", find: ["x.name"] },
  forms: { group: "Audits and scans", one: "audit form", many: "audit forms", icon: "code", from: "audit_widgets x", own: "x.owner_id", name: "x.name", state: "CASE WHEN x.active THEN 'active' ELSE 'off' END", at: "x.created_at", find: ["x.name"], href: "/gmb/audit-widget/{id}", list: "/gmb/audit-widget" },
  leads: { group: "Audits and scans", one: "audit request", many: "audit requests", icon: "inbox", from: "audit_requests x", own: "x.owner_id", name: "coalesce(nullif(x.name, ''), x.email)", note: "concat_ws(' · ', x.business->>'name', x.email)", state: "x.stage", at: "x.created_at", find: ["x.name", "x.email", "x.business->>'name'"], ref: "x.widget_id", href: "/gmb/audit-widget?widget={ref}&by={user}" },

  // ---------- outreach ----------
  contacts: { group: "Outreach", one: "contact", many: "contacts", icon: "contacts", from: "contacts x", own: "x.created_by", name: "x.email", note: "concat_ws(' · ', nullif(trim(x.first_name || ' ' || x.last_name), ''), nullif(x.company, ''), nullif(x.domain, ''))", state: "x.status", at: "x.created_at", find: ["x.email", "x.domain", "x.first_name", "x.last_name", "x.company"], href: "/contacts/{id}", list: "/contacts" },
  lists: { group: "Outreach", one: "list", many: "lists", icon: "lists", from: "lists x", own: "x.created_by", name: "x.name", note: "(SELECT count(*) || ' contacts' FROM list_contacts l WHERE l.list_id = x.id)", at: "x.created_at", find: ["x.name"], href: "/contacts?list={id}&by={user}", list: "/lists" },
  templates: { group: "Outreach", one: "template", many: "templates", icon: "templates", from: "templates x", own: "x.created_by", name: "x.name", note: "x.subject", at: "x.created_at", find: ["x.name", "x.subject"], href: "/templates/{id}", list: "/templates" },
  campaigns: { group: "Outreach", one: "campaign", many: "campaigns", icon: "campaigns", from: "campaigns x", own: "x.owner_id", name: "x.name", state: "x.status", at: "x.created_at", find: ["x.name"], href: "/campaigns/{id}", list: "/campaigns" },
  // an email whose mailbox was removed still belongs to the user of its campaign
  emails: { group: "Outreach", one: "email sent", many: "emails sent", icon: "send", from: "messages x", own: "(x.mailbox_id = ANY(ARRAY(SELECT id FROM mailboxes WHERE owner_id = $U)) OR (x.mailbox_id IS NULL AND x.campaign_id = ANY(ARRAY(SELECT id FROM campaigns WHERE owner_id = $U))))", name: "coalesce(nullif(x.subject, ''), '(no subject)')", note: "'To ' || x.to_email", state: "x.status", at: "x.sent_at", sort: true, find: ["x.subject", "x.to_email"], ref: "x.contact_id", href: "/contacts/{ref}" },
  incoming: { group: "Outreach", one: "email received", many: "emails received", icon: "inbox", from: "inbound_messages x", own: "x.mailbox_id = ANY(ARRAY(SELECT id FROM mailboxes WHERE owner_id = $U))", name: "coalesce(nullif(x.subject, ''), '(no subject)')", note: "'From ' || concat_ws(' ', nullif(x.from_name, ''), x.from_email)", state: "x.kind", at: "x.received_at", find: ["x.subject", "x.from_email", "x.from_name"], ref: "x.contact_id", href: "/inbox/{ref}", list: "/inbox" },
  mailboxes: { group: "Outreach", one: "mailbox", many: "mailboxes", icon: "mailboxes", from: "mailboxes x", own: "x.owner_id", name: "x.email", note: "coalesce(x.last_error, x.from_name)", state: "x.status", at: "x.created_at", find: ["x.email"], href: "/mailboxes/{id}", list: "/mailboxes" },
  deals: { group: "Outreach", one: "deal", many: "deals", icon: "deals", from: "deals x", own: "x.owner_id", name: "x.website", note: "concat_ws(' · ', nullif(x.client, ''), x.currency || ' ' || coalesce(x.final_price, x.quoted_price))", state: "x.stage", at: "x.created_at", find: ["x.website", "x.client"], href: "/deals/{id}", list: "/deals" },
  blocked: { group: "Outreach", one: "address blocked by hand", many: "addresses blocked by hand", icon: "block", from: sql`${blockedBy} b JOIN suppressions x ON x.id = b.id`, own: "b.user_id", name: "x.value", note: "nullif(x.note, '')", state: "x.kind", at: "x.created_at", find: ["x.value"], list: "/suppression" },

  // ---------- reply desk ----------
  savedReplies: { group: "Reply desk", one: "saved reply", many: "saved replies", icon: "replyDesk", from: "saved_replies x", own: "x.created_by", name: "x.title", note: "concat_ws(' · ', nullif(x.category, ''), 'used ' || x.use_count || ' times')", state: "x.visibility", at: "x.created_at", find: ["x.title", "x.body", "x.category"], href: "/reply-desk/{id}", list: "/reply-desk" },
  facts: { group: "Reply desk", one: "fact", many: "facts", icon: "replyDesk", from: "knowledge_facts x", own: "x.created_by", name: "x.topic", note: "left(x.content, 160)", at: "x.created_at", find: ["x.topic", "x.content"], list: "/reply-desk/knowledge" },
  questions: { group: "Reply desk", one: "question asked", many: "questions asked", icon: "replyDesk", from: "desk_queries x", own: "x.user_id", name: "left(x.message, 160)", note: "nullif(x.client_name, '')", at: "x.created_at", find: ["x.message", "x.client_name"], list: "/reply-desk/ask" },

  // ---------- link building ----------
  linkCampaigns: { group: "Link building", one: "link campaign", many: "link campaigns", icon: "link", from: "link_campaigns x", own: "x.owner_id", name: "coalesce(nullif(x.name, ''), 'Campaign ' || x.number)", note: "concat_ws(' · ', nullif(x.business_name, ''), nullif(x.website, ''))", state: "x.status", at: "x.created_at", find: ["x.name", "x.business_name", "x.website"], href: "/link-building/{id}", list: "/link-building/all" },
  links: { group: "Link building", one: "link", many: "links", icon: "link", from: "link_activities x JOIN link_campaigns c ON c.id = x.campaign_id", own: "c.owner_id", name: "coalesce(nullif(x.title, ''), x.posted_url, 'Planned link')", note: "concat_ws(' · ', c.name, x.target_url)", state: "CASE WHEN x.lost_at IS NOT NULL THEN 'lost' ELSE x.status END", at: "coalesce(x.posted_at, c.created_at)", find: ["x.title", "x.posted_url", "x.target_url", "c.name"], ref: "x.campaign_id", href: "/link-building/{ref}", list: "/link-building/links" },
  linkReports: { group: "Link building", one: "link report", many: "link reports", icon: "download", from: "link_reports x JOIN link_campaigns c ON c.id = x.campaign_id", own: "c.owner_id", name: "x.name", note: "c.name", state: "CASE WHEN x.published_at IS NULL THEN 'draft' ELSE 'published' END", at: "x.created_at", find: ["x.name", "c.name"], ref: "x.campaign_id", href: "/link-building/{ref}" },
  linkImages: { group: "Link building", one: "link file", many: "link files", icon: "image", from: "link_media x JOIN link_campaigns c ON c.id = x.campaign_id", own: "c.owner_id", name: "x.name", note: "c.name || ' · ' || round(x.size / 1024.0) || ' KB'", at: "x.created_at", find: ["x.name", "c.name"], ref: "x.campaign_id", href: "/link-building/{ref}" },
  creditAsks: { group: "Link building", one: "credit request", many: "credit requests", icon: "dollar", from: "link_credit_asks x", own: "x.user_id", name: CREDITS, note: "concat_ws(' · ', nullif(x.note, ''), 'Declined: ' || nullif(x.reason, ''))", state: "x.status", at: "x.created_at", find: ["x.note", "x.reason"], href: "/credits?by={user}" },
  creditOrders: { group: "Link building", one: "credit purchase", many: "credit purchases", icon: "dollar", from: "credit_orders x", own: "x.user_id", where: "x.kind IN ('buy', 'package')", name: `CASE WHEN x.kind = 'package' THEN (x.detail->'package'->>'name') || ' package' ELSE ${CREDITS} END`, note: "concat_ws(' · ', to_char(x.price, 'FM999,999,990.00') || ' ' || x.currency, CASE WHEN x.bonus > 0 THEN x.bonus || ' bonus audit credits' END, 'Promo code ' || nullif(x.promo, ''), nullif(x.error, ''))", state: "CASE x.status WHEN 'created' THEN 'not paid' WHEN 'expired' THEN 'not paid' ELSE x.status END", at: "x.created_at", find: ["x.promo", "x.unit"], href: "/activity/purchases/{id}" },

  // ---------- account ----------
  ai: { group: "Account", one: "AI request", many: "AI requests", icon: "sparkle", from: "ai_usage x", own: "x.user_id", name: "replace(x.feature, '_', ' ')", note: "x.model || ' · ' || (x.input_tokens + x.output_tokens) || ' tokens'", at: "x.created_at", find: ["x.feature", "x.model"], id: "bigint" },
  notifications: { group: "Account", one: "notification", many: "notifications", icon: "bell", from: "notifications x", own: "x.user_id", name: "x.title", note: "nullif(x.body, '')", state: "CASE WHEN x.read_at IS NULL THEN 'unread' ELSE 'read' END", at: "x.created_at", find: ["x.title", "x.body"] },
  devices: { group: "Account", one: "signed-in device", many: "signed-in devices", icon: "shield", from: "sessions x", own: "x.user_id", where: "x.expires_at > now()", name: "coalesce(nullif(x.user_agent, ''), 'Unknown browser')", note: "'IP ' || x.ip", at: "x.last_seen_at", find: ["x.user_agent", "x.ip"], id: "text" },
  // five rows of `settings` at most. Of the logo only that there is one, and never a password of a client link: those are only kept as a hash
  branding: {
    group: "Account", one: "report branding setting", many: "report branding settings", icon: "palette", from: "(SELECT key AS id, value AS v, updated_at FROM settings) x", id: "text",
    own: "x.id = ANY(ARRAY['brand:user:' || $U, 'brand:logo:' || $U, 'brand:offer:' || $U, 'brand:domain:' || $U, 'brand:use:' || $U])",
    name: BRAND_PART, note: `CASE split_part(x.id, ':', 2)
      WHEN 'user' THEN concat_ws(' · ', nullif(x.v->>'name', ''), nullif(x.v->>'website', ''), nullif(x.v->>'accent', ''), CASE WHEN x.v->>'hide' = 'true' THEN 'PitchGix name hidden' END)
      WHEN 'offer' THEN concat_ws(' · ', nullif(x.v->>'service', ''), nullif(x.v->>'price', ''))
      WHEN 'domain' THEN x.v->>'host'
      WHEN 'use' THEN coalesce(nullif(concat_ws(' · ', CASE WHEN x.v->>'passwords' = 'true' THEN 'password on new links' END, CASE WHEN x.v->>'campaigns' = 'true' THEN 'campaign link reports' END, CASE WHEN x.v->'send'->>'on' = 'true' THEN 'emails from their own address' END), ''), 'everything off') END`,
    state: "CASE WHEN x.id NOT LIKE 'brand:domain:%' THEN NULL WHEN x.v->>'state' = 'live' THEN 'active' ELSE 'pending' END",
    at: "x.updated_at", find: [BRAND_PART, "x.v->>'name'", "x.v->>'website'", "x.v->>'service'", "x.v->>'host'"],
  },
  extensions: { group: "Account", one: "browser extension link", many: "browser extension links", icon: "puzzle", from: "api_tokens x", own: "x.user_id", name: "x.name", note: "'Last used ' || to_char(x.last_used_at, 'DD Mon YYYY')", state: "CASE WHEN x.revoked_at IS NULL THEN 'active' ELSE 'off' END", at: "x.created_at", find: ["x.name"] },
  signins: { group: "Account", one: "sign-in or account change", many: "sign-ins and account changes", icon: "clock", from: "audit_log x", own: "x.user_id", where: `x.action <> ALL('{${SHOWN_ACTIONS.join(",")}}')`, name: "x.action", note: "nullif(left(x.details::text, 160), '{}')", at: "x.created_at", find: ["x.action"], id: "bigint" },
} satisfies Record<string, Kind>;

export type DataKey = keyof typeof KINDS;
const ALL = Object.entries(KINDS) as [DataKey, Kind][];
/** What the page needs to draw its list of kinds. */
export const DATA_KINDS = ALL.map(([key, k]) => ({ key, group: k.group, one: k.one, many: k.many, icon: k.icon, list: k.list }));
export const isDataKey = (v: unknown): v is DataKey => typeof v === "string" && Object.hasOwn(KINDS, v);

const adminOnly = (viewer: Pick<CurrentUser, "role">) => { if (viewer.role !== "admin") throw new Error("Only an admin can do this."); };

/** FROM and WHERE of a kind for one user. */
function rowsOf(k: Kind, userId: string): SQL {
  const own = k.own.includes("$U") ? sql.join(k.own.split("$U").map((x) => sql.raw(x)), sql`${userId}::uuid`) : sql`${sql.raw(k.own)} = ${userId}`;
  return sql`FROM ${typeof k.from === "string" ? sql.raw(k.from) : k.from} WHERE ${own} ${k.where ? sql.raw(`AND ${k.where}`) : sql``}`;
}

/** ?show= of a number that adds up several kinds: it opens the kind the user has most of. */
export const SUMS: Record<string, DataKey[]> = { checks: ["audits", "deep", "scans", "crawls"], work: ["campaigns", "linkCampaigns"] };

/** A count stops here: "100,000+" says enough, and a user with millions of rows stays quick to open. */
export const COUNT_MAX = 100_000;

/** How many of each kind the user has. */
export async function dataCounts(viewer: Pick<CurrentUser, "role">, userId: string): Promise<Record<DataKey, number>> {
  adminOnly(viewer);
  const r = await db.execute<Record<DataKey, number>>(sql`SELECT ${sql.join(ALL.map(([key, k]) => sql`(SELECT count(*)::int FROM (SELECT 1 ${rowsOf(k, userId)} LIMIT ${COUNT_MAX + 1}) q) AS ${sql.identifier(key)}`), sql`, `)}`);
  return r.rows[0];
}

export type DataRow = { id: string; name: string; note: string | null; state: string | null; at: Date | null; href: string | null };
export const DATA_PAGE = 50;

/** One page of a kind, newest first. `after` is the cursor of the page before ("time|id"): page 2,000 is as quick as page 2. */
export async function dataRows(viewer: Pick<CurrentUser, "role">, userId: string, key: DataKey, o: { q?: string; after?: string }): Promise<{ rows: DataRow[]; next: string | null }> {
  adminOnly(viewer);
  const k: Kind = KINDS[key], at = sql.raw(k.at), id = sql.raw("x.id"), type = sql.raw(k.id ?? "uuid");
  const q = o.q?.trim().slice(0, 100);
  const cut = /^(\d{4}-\d\d-\d\d[\d:. +-]{6,30})\|([\w-]{1,100})$/.exec(o.after ?? "");
  const r = await db.execute<{ id: string; name: string | null; note: string | null; state: string | null; at: string | Date | null; cursor: string; ref: string | null }>(sql`
    SELECT ${id}::text AS id, ${sql.raw(k.name)} AS name, ${sql.raw(k.note ?? "NULL")}::text AS note, ${sql.raw(k.state ?? "NULL")}::text AS state,
      ${at} AS at, ${at}::text || '|' || ${id}::text AS cursor, ${sql.raw(k.ref ?? "NULL")}::text AS ref
    ${rowsOf(k, userId)}
      ${q ? sql`AND (${sql.join(k.find.map((c) => sql`${sql.raw(c)} ILIKE ${`%${q.replace(/[\\%_]/g, "\\$&")}%`}`), sql` OR `)})` : sql``}
      ${cut ? sql`AND (${at}, ${id}) < (${cut[1]}::timestamptz, ${cut[2]}::${type})` : sql``}
    ORDER BY ${k.sort ? sql`${at} + interval '0'` : at} DESC, ${id} DESC LIMIT ${DATA_PAGE + 1}`);
  const rows = r.rows.slice(0, DATA_PAGE);
  return {
    rows: rows.map((x) => ({
      id: x.id, name: x.name || "No name", note: x.note || null, state: x.state, at: x.at ? new Date(x.at) : null,
      href: k.href && (x.ref || !k.href.includes("{ref}")) ? k.href.replace("{id}", x.id).replace("{ref}", x.ref ?? "").replace("{user}", userId) : null,
    })),
    next: r.rows.length > DATA_PAGE ? rows[rows.length - 1].cursor : null,
  };
}
