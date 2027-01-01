import {
  pgTable, uuid, text, timestamp, boolean, integer, jsonb, bigserial, serial, primaryKey, index, uniqueIndex, numeric, real, date, customType, check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { AutoTopUp, CreditUnit, Held } from "../lib/link-building/credit-plan";
import type { PageCheck } from "../lib/link-building/page-check";
import type { BusinessSetup } from "../lib/link-building/wizard-data";
import type { AuditResults, AuditSummary, ProfileEntry } from "../lib/gmb/types";
import type { AiSummary, GridConfig, KeywordData, ScheduleRule } from "../lib/gmb/grid/types";
import type { DeepGoal, DeepRival } from "../lib/gmb/deep/types";
import type { GridBusiness } from "../lib/gmb/grid/types";
import type { AskChannel as ReviewAskChannel, CustomerSource, CustomerStatus } from "../lib/gmb/asks/types";
import type { Cta, Happening, ImageMode, PhotoSource, Plan, PostSource, Topic } from "../lib/gmb/posts/types";
import type { AlertKind, GoogleStatus, SavedFilter } from "../lib/gmb/birdeye/types";
import type { AutoReply, DraftStatus, PostImage, PostStatus, ReplyState, ReviewSource, ReviewVersion } from "../lib/gmb/reviews/types";
import type { Channels, Device, Line, MapRuleId, MapRules, PageShare, RuleId, RuleSet } from "../lib/gmb/rank/rules";
import type { Overview } from "../lib/gmb/rank/overview-rules";
import type { LeadStage, WidgetMode, WidgetOptions } from "../lib/gmb/widget/types";
import type { Finding, PageData, RunDelta, RunExtras, RunStatus, RunSummary, SiteSettings } from "../lib/site-audit/types";
import type { ContactEnquiryType } from "../lib/contact-enquiry";
import type { RichDoc } from "../components/support/rich-text";
import type { IssueType, Priority, Status as TicketStatus } from "../lib/support/tickets";
import type { Plan as AssistantPlan, RunState as AssistantRunState } from "../lib/assistant/types";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------- Team ----------

/** A group of users and the tools they may open (keys from src/lib/tools.ts). Admins always get every tool. */
export const teams = pgTable("teams", {
  id: id(),
  name: text("name").notNull(),
  tools: jsonb("tools").$type<string[]>().notNull().default([]),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("teams_name_uq").on(sql`lower(${t.name})`)]);
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"admin" | "member">().notNull().default("member"),
  // a member sees only their team's tools; no team means no tools until an admin picks one
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  lastLoginAt: ts("last_login_at"),
  passwordChangedAt: ts("password_changed_at"),
  // two-step sign-in (TOTP, RFC 6238); secrets are AES-256-GCM encrypted
  totpSecretEnc: text("totp_secret_enc"),
  totpPendingEnc: text("totp_pending_enc"),
  totpEnabledAt: ts("totp_enabled_at"),
  totpLastStep: integer("totp_last_step"),
  recoveryCodes: jsonb("recovery_codes").$type<string[]>().notNull().default([]), // sha256 of unused codes
  createdAt: createdAt(),
}, (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)]);

/**
 * How much each user has, for sorting the admins' Users table without counting every row of every user. Written by
 * refreshUserStats() (src/lib/users/stats.ts) from the real rows; safe to empty at any time.
 */
export const userStats = pgTable("user_stats", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  businesses: integer("businesses").notNull().default(0),
  /** profile audits, deep audits, map scans and website crawls */
  checks: integer("checks").notNull().default(0),
  contacts: integer("contacts").notNull().default(0),
  campaigns: integer("campaigns").notNull().default(0),
  /** what waits for this user, the same things as "Needs you" on their dashboard */
  waiting: integer("waiting").notNull().default(0),
  lastActiveAt: ts("last_active_at"),
  countedAt: ts("counted_at").notNull().defaultNow(),
}, (t) => [index("user_stats_counted_idx").on(t.countedAt)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256 of the cookie token
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

/** Namespaced counters for sign-in protection and public-tool request limits. */
export const authAttempts = pgTable("auth_attempts", {
  key: text("key").primaryKey(),
  fails: integer("fails").notNull().default(0),
  firstAt: ts("first_at").notNull().defaultNow(),
  lockedUntil: ts("locked_until"),
});

export const contactEnquiries = pgTable("contact_enquiries", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  subject: text("subject").notNull(),
  type: text("type").$type<ContactEnquiryType>().notNull(),
  message: text("message").notNull(),
  createdAt: createdAt(),
}, (t) => [
  check("contact_enquiries_type_check", sql`${t.type} IN ('General Support', 'Technical Issues', 'Campaign Management', 'Account Issues', 'Other')`),
  index("contact_enquiries_created_idx").on(t.createdAt),
]);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  details: jsonb("details"),
  createdAt: createdAt(),
}, (t) => [index("audit_created_idx").on(t.createdAt), index("audit_user_idx").on(t.userId, t.id), index("audit_action_idx").on(t.action, t.id)]);

// ---------- Mailboxes ----------
export type MailboxProvider = "smtp" | "gmail" | "microsoft";
export const mailboxes = pgTable("mailboxes", {
  id: id(),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  provider: text("provider").$type<MailboxProvider>().notNull(),
  email: text("email").notNull(),
  fromName: text("from_name").notNull().default(""),
  replyTo: text("reply_to"),
  // SMTP / IMAP (provider = smtp)
  smtpHost: text("smtp_host"),
  smtpPort: integer("smtp_port"),
  smtpSecure: boolean("smtp_secure"),
  imapHost: text("imap_host"),
  imapPort: integer("imap_port"),
  imapSecure: boolean("imap_secure"),
  username: text("username"),
  // Gmail / Outlook keep their own copy of mail sent over SMTP; most other hosts need it appended over IMAP.
  saveSentCopy: boolean("save_sent_copy").notNull().default(true),
  // password (smtp) or OAuth refresh token (gmail / microsoft) - AES-256-GCM encrypted
  secretEnc: text("secret_enc"),
  // sending rules
  dailyLimit: integer("daily_limit").notNull().default(30),
  minGapSec: integer("min_gap_sec").notNull().default(120),
  maxGapSec: integer("max_gap_sec").notNull().default(300),
  windowStart: text("window_start").notNull().default("09:00"),
  windowEnd: text("window_end").notNull().default("18:00"),
  sendDays: jsonb("send_days").$type<number[]>().notNull().default([1, 2, 3, 4, 5]), // 1 = Monday ... 7 = Sunday
  timezone: text("timezone").notNull(),
  warmupEnabled: boolean("warmup_enabled").notNull().default(true),
  warmupStart: integer("warmup_start").notNull().default(5),
  warmupIncrement: integer("warmup_increment").notNull().default(2),
  warmupStartedAt: ts("warmup_started_at"),
  signatureHtml: text("signature_html").notNull().default(""),
  status: text("status").$type<"active" | "paused" | "error">().notNull().default("active"),
  lastError: text("last_error"),
  nextSendAt: ts("next_send_at"),
  lastSyncAt: ts("last_sync_at"),
  syncState: jsonb("sync_state").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("mailboxes_email_uq").on(sql`lower(${t.email})`), index("mailboxes_owner_idx").on(t.ownerId)]);

// ---------- Contacts ----------
export type ContactStatus = "active" | "unsubscribed" | "bounced" | "invalid";
export const contacts = pgTable("contacts", {
  id: id(),
  email: text("email").notNull(),
  firstName: text("first_name").notNull().default(""),
  lastName: text("last_name").notNull().default(""),
  domain: text("domain").notNull().default(""),
  website: text("website").notNull().default(""),
  company: text("company").notNull().default(""),
  contactPage: text("contact_page").notNull().default(""),
  phone: text("phone").notNull().default(""),
  custom: jsonb("custom").$type<Record<string, string>>().notNull().default({}),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  notes: text("notes").notNull().default(""),
  source: text("source").notNull().default("manual"),
  /** Inbox: the conversation was marked done at this time (a newer reply reopens it). */
  inboxDoneAt: ts("inbox_done_at"),
  status: text("status").$type<ContactStatus>().notNull().default("active"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  // each user has their own contacts: the same email may belong to two users
  uniqueIndex("contacts_owner_email_uq").on(t.createdBy, sql`lower(${t.email})`),
  index("contacts_domain_idx").on(t.domain),
  index("contacts_created_idx").on(t.createdAt),
  index("contacts_owner_created_idx").on(t.createdBy, t.createdAt, t.id),
]);

export const lists = pgTable("lists", {
  id: id(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("lists_owner_idx").on(t.createdBy)]);

export const listContacts = pgTable("list_contacts", {
  listId: uuid("list_id").notNull().references(() => lists.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  addedAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.listId, t.contactId] }), index("list_contacts_contact_idx").on(t.contactId)]);

export const suppressions = pgTable("suppressions", {
  id: id(),
  kind: text("kind").$type<"email" | "domain">().notNull(),
  value: text("value").notNull(), // lower-case email or domain
  reason: text("reason").$type<"unsubscribed" | "bounced" | "manual" | "complaint">().notNull(),
  note: text("note").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("suppressions_uq").on(t.kind, t.value)]);

// ---------- Templates ----------
export const templates = pgTable("templates", {
  id: id(),
  name: text("name").notNull(),
  subject: text("subject").notNull().default(""),
  bodyHtml: text("body_html").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("templates_owner_idx").on(t.createdBy, t.updatedAt)]);

// ---------- Campaigns ----------
export type CampaignStatus = "draft" | "active" | "paused" | "completed";
export type CampaignSettings = {
  trackOpens: boolean;
  trackClicks: boolean;
  includeUnsubscribe: boolean;
  stopOnReply: boolean;
  stopDomainOnReply: boolean;   // one reply stops every contact of the same domain in this campaign
  stopOnAutoReply: boolean;
  skipIfInOtherCampaign: boolean;
  /** what it is about: offer, newsletter, deal ... */
  kind?: CampaignKind;
};
export type CampaignKind = "update" | "offer" | "newsletter" | "approach" | "followup" | "deal";
export const campaigns = pgTable("campaigns", {
  id: id(),
  name: text("name").notNull(),
  status: text("status").$type<CampaignStatus>().notNull().default("draft"),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  mailboxIds: jsonb("mailbox_ids").$type<string[]>().notNull().default([]),
  settings: jsonb("settings").$type<CampaignSettings>().notNull(),
  startedAt: ts("started_at"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("campaigns_owner_idx").on(t.ownerId)]);

export const campaignSteps = pgTable("campaign_steps", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  position: integer("position").notNull(), // 0 = first email
  delayMinutes: integer("delay_minutes").notNull().default(0), // wait after the previous step
  subject: text("subject").notNull().default(""), // empty on a follow-up = reply in the same thread
  bodyHtml: text("body_html").notNull().default(""),
}, (t) => [uniqueIndex("campaign_steps_pos_uq").on(t.campaignId, t.position)]);

export type EnrollmentStatus =
  | "active" | "completed" | "replied" | "bounced" | "unsubscribed" | "stopped" | "failed" | "skipped";
export const enrollments = pgTable("enrollments", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  mailboxId: uuid("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  status: text("status").$type<EnrollmentStatus>().notNull().default("active"),
  statusReason: text("status_reason").notNull().default(""),
  nextStep: integer("next_step").notNull().default(0),
  nextSendAt: ts("next_send_at"),
  attempts: integer("attempts").notNull().default(0),
  lastSentAt: ts("last_sent_at"),
  repliedAt: ts("replied_at"),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("enrollments_uq").on(t.campaignId, t.contactId),
  index("enrollments_due_idx").on(t.status, t.nextSendAt),
  index("enrollments_contact_idx").on(t.contactId),
]);

// One row per email sent. Its id is also the tracking id in pixel / link / unsubscribe URLs.
/** `step_position` of an email that asks a customer for a review (Get reviews). It belongs to no campaign or contact. */
export const REVIEW_REQUEST_STEP = -1;
export const messages = pgTable("messages", {
  id: id(),
  campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  enrollmentId: uuid("enrollment_id").references(() => enrollments.id, { onDelete: "set null" }),
  stepPosition: integer("step_position"),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  mailboxId: uuid("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  bodyHtml: text("body_html").notNull(),
  messageIdHeader: text("message_id_header"),
  providerMessageId: text("provider_message_id"),
  threadId: text("thread_id"),
  // sending = written just before a campaign email goes out; still there later = it went out but could not be recorded
  status: text("status").$type<"sending" | "sent" | "failed" | "bounced">().notNull(),
  error: text("error"),
  sentAt: ts("sent_at").notNull().defaultNow(),
  openCount: integer("open_count").notNull().default(0),
  firstOpenAt: ts("first_open_at"),
  clickCount: integer("click_count").notNull().default(0),
  firstClickAt: ts("first_click_at"),
  repliedAt: ts("replied_at"),
  bouncedAt: ts("bounced_at"),
  /** Set for replies written in the inbox (null = sent by a campaign). */
  sentByUserId: uuid("sent_by_user_id").references(() => users.id, { onDelete: "set null" }),
}, (t) => [
  index("messages_mailbox_sent_idx").on(t.mailboxId, t.sentAt),
  index("messages_campaign_idx").on(t.campaignId),
  index("messages_contact_idx").on(t.contactId, t.sentAt),
  index("messages_msgid_idx").on(t.messageIdHeader),
  index("messages_thread_idx").on(t.threadId),
  index("messages_sent_idx").on(t.sentAt),
]);

export type EventType = "sent" | "open" | "click" | "reply" | "auto_reply" | "bounce" | "unsubscribe" | "failed";
export const events = pgTable("events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  type: text("type").$type<EventType>().notNull(),
  messageId: uuid("message_id").references(() => messages.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
  campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  mailboxId: uuid("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  url: text("url"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  isBot: boolean("is_bot").notNull().default(false),
  botReason: text("bot_reason"),
  detail: text("detail"),
  createdAt: createdAt(),
}, (t) => [
  index("events_created_idx").on(t.createdAt),
  index("events_message_idx").on(t.messageId),
  index("events_contact_idx").on(t.contactId),
  index("events_campaign_type_idx").on(t.campaignId, t.type),
  index("events_mailbox_idx").on(t.mailboxId, t.createdAt),
]);

// Replies (and bounce notices) found in the connected inboxes.
export type ReplyIntent = "price_request" | "negotiation" | "site_metrics" | "content_question" | "sample_request" | "ready_to_publish" | "payment" | "not_interested" | "other";
export type ReplyPriority = "urgent" | "high" | "normal" | "low";
export type ReplyAnalysis = {
  intent: ReplyIntent; priority: ReplyPriority; reason: string; summary: string; questions: string[];
  suggestions: { replyId: string; match: number; reason: string }[];
  model: string; at: string;
};
export const inboundMessages = pgTable("inbound_messages", {
  id: id(),
  mailboxId: uuid("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull(), // IMAP "uidvalidity:uid", Gmail id or Graph id
  kind: text("kind").$type<"reply" | "auto_reply" | "bounce" | "unsubscribe">().notNull(),
  messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  fromEmail: text("from_email").notNull(),
  fromName: text("from_name").notNull().default(""),
  subject: text("subject").notNull().default(""),
  snippet: text("snippet").notNull().default(""),
  /** Text of the reply without the quoted earlier email (replies only). */
  bodyText: text("body_text").notNull().default(""),
  messageIdHeader: text("message_id_header"),
  threadId: text("thread_id"),
  /** A price found in the reply, e.g. "$80" (see lib/price.ts). */
  priceMentioned: text("price_mentioned"),
  /** AI reading of this reply (what they ask, priority, suggested saved replies), set when the conversation is opened. */
  ai: jsonb("ai").$type<ReplyAnalysis>(),
  readAt: ts("read_at"),
  receivedAt: ts("received_at").notNull(),
  createdAt: createdAt(),
}, (t) => [
  index("inbound_message_idx").on(t.messageId),
  index("inbound_contact_idx").on(t.contactId, t.receivedAt),
  uniqueIndex("inbound_provider_uq").on(t.mailboxId, t.providerId),
  index("inbound_received_idx").on(t.receivedAt),
  index("inbound_mailbox_idx").on(t.mailboxId, t.receivedAt),
]);

// ---------- Deals (guest post / PR price negotiation) ----------
export const DEAL_STAGES = ["contacted", "replied", "price_received", "negotiating", "agreed", "published", "paid", "lost"] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

export const deals = pgTable("deals", {
  id: id(),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  website: text("website").notNull(),
  stage: text("stage").$type<DealStage>().notNull().default("contacted"),
  currency: text("currency").notNull().default("USD"),
  quotedPrice: numeric("quoted_price", { precision: 12, scale: 2 }),
  finalPrice: numeric("final_price", { precision: 12, scale: 2 }),
  /** The client the guest post / link is for. */
  client: text("client").notNull().default(""),
  targetUrl: text("target_url").notNull().default(""),
  publishedUrl: text("published_url").notNull().default(""),
  notes: text("notes").notNull().default(""),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  stageChangedAt: ts("stage_changed_at").notNull().defaultNow(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  index("deals_stage_idx").on(t.stage, t.stageChangedAt),
  index("deals_contact_idx").on(t.contactId),
  index("deals_owner_idx").on(t.ownerId, t.updatedAt),
  index("deals_updated_idx").on(t.updatedAt),
]);

export const dealActivity = pgTable("deal_activity", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind").$type<"created" | "stage" | "price" | "note" | "reply">().notNull(),
  text: text("text").notNull(),
  createdAt: createdAt(),
}, (t) => [index("deal_activity_deal_idx").on(t.dealId, t.createdAt)]);

// ---------- Reply Desk: saved replies and team knowledge ----------
export type ReplyVisibility = "team" | "personal";

/** A ready-made answer the team pastes into inbox replies. Plain text with {{variables}}. */
export const savedReplies = pgTable("saved_replies", {
  id: id(),
  title: text("title").notNull(),
  category: text("category").notNull().default(""),
  /** Typed after "/" in the reply box, e.g. "price". Lower case, unique per person who can see it. */
  shortcut: text("shortcut").notNull().default(""),
  body: text("body").notNull(),
  /** team = everyone may see and use it, only its creator or an admin edits it; personal = only its creator (and admins). */
  visibility: text("visibility").$type<ReplyVisibility>().notNull().default("team"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  useCount: integer("use_count").notNull().default(0),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  index("saved_replies_owner_idx").on(t.visibility, t.createdBy),
]);

/** One row each time a saved reply went out in an inbox reply (for usage and, later, outcome stats). */
export const savedReplyUses = pgTable("saved_reply_uses", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  replyId: uuid("reply_id").notNull().references(() => savedReplies.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  usedAt: ts("used_at").notNull().defaultNow(),
}, (t) => [
  index("saved_reply_uses_reply_idx").on(t.replyId, t.usedAt),
  index("saved_reply_uses_contact_idx").on(t.contactId),
]);

/** Facts the team answers with: prices, payment methods, turnaround, rules. */
export const knowledgeFacts = pgTable("knowledge_facts", {
  id: id(),
  topic: text("topic").notNull(),
  content: text("content").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("knowledge_topic_idx").on(t.topic), index("knowledge_owner_idx").on(t.createdBy)]);

/** One row per AI request, for the cost shown in Settings. */
export const aiUsage = pgTable("ai_usage", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  feature: text("feature").notNull(),
  model: text("model").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index("ai_usage_created_idx").on(t.createdAt), index("ai_usage_user_idx").on(t.userId, t.id)]);

// ---------- Reply Desk phase 3: Ask box and browser extension ----------
export type AskChannel = "whatsapp" | "linkedin" | "email" | "other";
export type AskResult = {
  summary: string; questions: string[];
  suggestions: { replyId: string; match: number; reason: string }[];
  factsUsed: string[]; missing: string[]; ai: boolean;
};

/** A client question asked in the Ask box or the browser extension, with the answer that was given. */
export const deskQueries = pgTable("desk_queries", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  source: text("source").$type<"app" | "extension">().notNull().default("app"),
  channel: text("channel").$type<AskChannel>().notNull().default("other"),
  clientName: text("client_name").notNull().default(""),
  message: text("message").notNull(),
  answer: text("answer").notNull().default(""),
  result: jsonb("result").$type<AskResult>(),
  /** set by the teammate: did the answer help? */
  helpful: boolean("helpful"),
  createdAt: createdAt(),
}, (t) => [index("desk_queries_user_idx").on(t.userId, t.createdAt), index("desk_queries_created_idx").on(t.createdAt)]);

/** Personal access tokens for the browser extension. Only a hash is stored. */
export const apiTokens = pgTable("api_tokens", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  /** first characters, to tell tokens apart in the list */
  prefix: text("prefix").notNull(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
  createdAt: createdAt(),
}, (t) => [index("api_tokens_user_idx").on(t.userId)]);

// ---------- GMB: Business Profile audit ----------

/** A business the GMB team looks after (or is pitching to). */
export const gmbClients = pgTable("gmb_clients", {
  id: id(),
  name: text("name").notNull(),
  /** Google place ID of the listing, when it was picked from Google search */
  placeId: text("place_id").notNull().default(""),
  /** the Google Maps link of the listing, if there is one */
  mapsUrl: text("maps_url").notNull().default(""),
  website: text("website").notNull().default(""),
  phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""),
  city: text("city").notNull().default(""),
  /** up to 3 search terms the client wants to be found for */
  keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
  notes: text("notes").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("gmb_clients_name_idx").on(sql`lower(${t.name})`), index("gmb_clients_owner_idx").on(t.createdBy, t.updatedAt), index("gmb_clients_updated_idx").on(t.updatedAt),
  index("gmb_clients_place_idx").on(t.placeId).where(sql`${t.placeId} <> ''`)]);

/** One audit of a client: what the teammate read from the profile, the automatic checks, the score. */
export const gmbAudits = pgTable("gmb_audits", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  /** first = before the work starts; followup = after work, compared with the one before */
  kind: text("kind").$type<"first" | "followup">().notNull().default("first"),
  status: text("status").$type<"running" | "done">().notNull().default("running"),
  /** copy of the client's website and keywords at the time, so later edits do not change old reports */
  website: text("website").notNull().default(""),
  keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
  profile: jsonb("profile").$type<ProfileEntry>().notNull(),
  results: jsonb("results").$type<AuditResults>().notNull().default({}),
  summary: jsonb("summary").$type<AuditSummary>(),
  score: integer("score"),
  /** link for the client report; null = not shared */
  shareToken: text("share_token").unique(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
}, (t) => [index("gmb_audits_client_idx").on(t.clientId, t.createdAt)]);

/**
 * A deep audit: one Business Profile audit and one multi-keyword grid scan of the same business, read together
 * with the competitors picked for it. The audit and the scan are ordinary rows; this ties them and keeps the rivals.
 */
export const gmbDeepAudits = pgTable("gmb_deep_audits", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  auditId: uuid("audit_id").references(() => gmbAudits.id, { onDelete: "set null" }),
  scanId: uuid("scan_id").references(() => gridScans.id, { onDelete: "set null" }),
  /** the report's name; "" = the business name */
  name: text("name").notNull().default(""),
  /** the rivals picked for the head-to-head, with what was read from their listing and website */
  rivals: jsonb("rivals").$type<DeepRival[]>().notNull().default([]),
  goal: text("goal").$type<DeepGoal>().notNull().default("visibility"),
  notes: text("notes").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  /** set when the report is shared with the client (for example from the audit widget): /r/deep/<token> */
  shareToken: text("share_token").unique(),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
}, (t) => [index("gmb_deep_audits_owner_idx").on(t.createdBy, t.createdAt), index("gmb_deep_audits_client_idx").on(t.clientId, t.createdAt)]);

/**
 * An audit form a user puts on their own website (in a frame). Visitors pick their business and get a
 * short audit; every request reaches the owner as a lead. The public key in the embed code only lets a
 * visitor send a request to this form.
 */
export const auditWidgets = pgTable("audit_widgets", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** where it sits, e.g. "Home page" (only the owner sees it) */
  name: text("name").notNull(),
  publicKey: text("public_key").notNull().unique(),
  active: boolean("active").notNull().default(true),
  /** what each request gets: free = the free report at once; manual = waits for approval; auto = the full audit on its own */
  approvalMode: text("approval_mode").$type<WidgetMode>().notNull().default("manual"),
  /** requests a day, counted over the last 24 hours; past it, requests are saved but nothing runs until approved */
  dailyLimit: integer("daily_limit").notNull().default(50),
  /** full audits a day that start without approval (auto mode) */
  autoDailyMax: integer("auto_daily_max").notNull().default(10),
  /** a finished report is emailed to the visitor at once; off = it waits for the owner to send it */
  autoSendReport: boolean("auto_send_report").notNull().default(true),
  /** the owner gets an email for every new request */
  notifyOwner: boolean("notify_owner").notNull().default(true),
  brandName: text("brand_name").notNull().default(""),
  brandColor: text("brand_color").notNull().default("#7c3aed"),
  logoUrl: text("logo_url").notNull().default(""),
  /** websites allowed to show the form, e.g. https://agency.com; empty = any website */
  allowedSites: jsonb("allowed_sites").$type<string[]>().notNull().default([]),
  /** the owner's mailbox every email of this form goes out from */
  mailboxId: uuid("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("audit_widgets_owner_idx").on(t.ownerId, t.createdAt)]);

/** One visitor's request from an audit widget: the lead, what they asked for, and the report made for it. */
export const auditRequests = pgTable("audit_requests", {
  id: id(),
  widgetId: uuid("widget_id").notNull().references(() => auditWidgets.id, { onDelete: "cascade" }),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  business: jsonb("business").$type<GridBusiness>().notNull(),
  /** the searches, area, competitors, goal and notes the visitor picked */
  options: jsonb("options").$type<WidgetOptions>().notNull(),
  stage: text("stage").$type<LeadStage>().notNull().default("pending"),
  /** the report being made or made: the free report or the full (deep) audit */
  tier: text("tier").$type<"free" | "full">().notNull().default("free"),
  /** the full audit started without the owner approving it */
  autoRun: boolean("auto_run").notNull().default(false),
  /** why it was held or blocked (cap, burst, auto_cap, bot, throwaway, no_credits, sent_free) */
  reason: text("reason").notNull().default(""),
  clientId: uuid("client_id").references(() => gmbClients.id, { onDelete: "set null" }),
  auditId: uuid("audit_id").references(() => gmbAudits.id, { onDelete: "set null" }),
  deepId: uuid("deep_id").references(() => gmbDeepAudits.id, { onDelete: "set null" }),
  /** the profile audit's score (the quick score) and the full audit's */
  score: integer("score"),
  auditScore: integer("audit_score"),
  /** the page the form was on, as the visitor's browser reported it */
  referrer: text("referrer").notNull().default(""),
  /** keyed hash of the visitor's network address (never the address itself) */
  ipHash: text("ip_hash").notNull().default(""),
  /** when the "we have your request" email, the owner's lead email and the report went out */
  receivedMailAt: ts("received_mail_at"),
  ownerMailAt: ts("owner_mail_at"),
  emailedAt: ts("emailed_at"),
  error: text("error").notNull().default(""),
  /** one runner at a time: the request is worked on until this time */
  leaseUntil: ts("lease_until"),
  createdAt: createdAt(),
}, (t) => [
  index("audit_requests_owner_idx").on(t.ownerId, t.createdAt),
  index("audit_requests_widget_idx").on(t.widgetId, t.createdAt),
  index("audit_requests_stage_idx").on(t.stage),
]);

/** A problem found by an audit, and the team's work on it. */
export const gmbIssues = pgTable("gmb_issues", {
  id: id(),
  auditId: uuid("audit_id").notNull().references(() => gmbAudits.id, { onDelete: "cascade" }),
  checkKey: text("check_key").notNull(),
  status: text("status").$type<"open" | "done" | "skipped">().notNull().default("open"),
  assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
  note: text("note").notNull().default(""),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("gmb_issues_audit_check_uq").on(t.auditId, t.checkKey)]);

// ---------- GMB: map rank grid scan ----------

/** A grid that is scanned again and again. */
export const gridSchedules = pgTable("grid_schedules", {
  id: id(),
  config: jsonb("config").$type<GridConfig>().notNull(),
  rule: jsonb("rule").$type<ScheduleRule>().notNull(),
  active: boolean("active").notNull().default(true),
  /** also email the person who made it when a run is finished */
  emailMe: boolean("email_me").notNull().default(false),
  nextRunAt: ts("next_run_at").notNull(),
  lastRunAt: ts("last_run_at"),
  lastError: text("last_error").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("grid_schedules_due_idx").on(t.nextRunAt), index("grid_schedules_owner_idx").on(t.createdBy)]);

/** One scan: up to 5 keywords searched on Google Maps from every point of a grid. */
export const gridScans = pgTable("grid_scans", {
  id: id(),
  config: jsonb("config").$type<GridConfig>().notNull(),
  status: text("status").$type<"running" | "done">().notNull().default("running"),
  /** one worker at a time: set while a request is searching for this scan */
  leaseUntil: ts("lease_until"),
  /** Google asked to slow down: no searches before this time */
  waitUntil: ts("wait_until"),
  limitHits: integer("limit_hits").notNull().default(0),
  scheduleId: uuid("schedule_id").references(() => gridSchedules.id, { onDelete: "set null" }),
  /** link for the client; null = not shared */
  shareToken: text("share_token").unique(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
}, (t) => [index("grid_scans_created_idx").on(t.createdAt), index("grid_scans_status_idx").on(t.status), index("grid_scans_owner_idx").on(t.createdBy, t.createdAt)]);

/** One keyword of a scan. */
export const gridResults = pgTable("grid_results", {
  id: id(),
  scanId: uuid("scan_id").notNull().references(() => gridScans.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  keyword: text("keyword").notNull(),
  data: jsonb("data").$type<KeywordData>().notNull(),
  /** points finished (found or failed) */
  done: integer("done").notNull().default(0),
  /** average rank over the measured points, not shown = 21; null until the keyword is finished */
  avgRank: numeric("avg_rank", { precision: 5, scale: 2, mode: "number" }),
  ai: jsonb("ai").$type<AiSummary>(),
}, (t) => [uniqueIndex("grid_results_scan_pos_uq").on(t.scanId, t.position)]);

/** Grid credits used per calendar month until teams got their own balances (0040). Nothing writes it any more: link_credits has every use. */
export const gridUsage = pgTable("grid_usage", {
  month: text("month").primaryKey(), // "2026-12"
  used: integer("used").notNull().default(0),
});

// ---------- Notifications ----------
export type NotificationKind = "reply" | "mailbox_error" | "gmb_issue" | "grid_scan" | "audit_lead" | "site_audit" | "gbp" | "review" | "link_campaign" | "credits" | "rank" | "mail" | "contact" | "support";
export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<NotificationKind>().notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  /** in-app path to open, e.g. /inbox/<contactId> */
  href: text("href").notNull().default(""),
  readAt: ts("read_at"),
  createdAt: createdAt(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);

// ---------- Site audit ----------

/** A website a user audits. Settings hold the business name, service area and page limit. */
export const siteProjects = pgTable("site_projects", {
  id: id(),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** the host name as typed and cleaned, e.g. "example.com" */
  domain: text("domain").notNull(),
  /** where the site answers after redirects, e.g. "https://www.example.com/" */
  startUrl: text("start_url").notNull(),
  settings: jsonb("settings").$type<SiteSettings>().notNull(),
  createdAt: createdAt(),
}, (t) => [index("site_projects_owner_idx").on(t.createdBy, t.createdAt)]);

/** One crawl of a project: queued, read page by page in the background, then analysed. */
export const siteRuns = pgTable("site_runs", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => siteProjects.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").$type<RunStatus>().notNull().default("queued"),
  /** which part of the analysis is next while status is "analysing" */
  phase: text("phase").notNull().default(""),
  maxPages: integer("max_pages").notNull(),
  pagesCrawled: integer("pages_crawled").notNull().default(0),
  pagesQueued: integer("pages_queued").notNull().default(0),
  /** the crawl stopped at the page limit before it ran out of pages */
  truncated: boolean("truncated").notNull().default(false),
  /** health: the share of read pages with no error on them; null until done */
  score: integer("score"),
  findings: jsonb("findings").$type<Finding[]>().notNull().default([]),
  summary: jsonb("summary").$type<RunSummary>(),
  extras: jsonb("extras").$type<RunExtras>().notNull().default({}),
  delta: jsonb("delta").$type<RunDelta>(),
  /** the read-only client report: /r/site/<token> */
  shareToken: text("share_token").unique(),
  error: text("error").notNull().default(""),
  leaseUntil: ts("lease_until"),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
}, (t) => [index("site_runs_project_idx").on(t.projectId, t.createdAt), index("site_runs_status_idx").on(t.status)]);

/** Every address a run found: queued until read, then what it gave back. */
export const sitePages = pgTable("site_pages", {
  id: id(),
  runId: uuid("run_id").notNull().references(() => siteRuns.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  hash: text("hash").notNull(),
  /** clicks from the home page; null = only in the sitemap so far */
  depth: integer("depth"),
  inSitemap: boolean("in_sitemap").notNull().default(false),
  /** the first page that linked here */
  foundOn: text("found_on").notNull().default(""),
  done: boolean("done").notNull().default(false),
  data: jsonb("data").$type<PageData>(),
}, (t) => [uniqueIndex("site_pages_run_hash_uq").on(t.runId, t.hash), index("site_pages_queue_idx").on(t.runId, t.done, t.depth)]);

/** A finding someone chose to hide on one page (urlHash) or the whole site (null), with their reason. */
export const siteIgnores = pgTable("site_ignores", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => siteProjects.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  urlHash: text("url_hash"),
  url: text("url").notNull().default(""),
  note: text("note").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("site_ignores_project_idx").on(t.projectId)]);

/** A Google account a user linked to read Search Console and Analytics for their site audits (read-only scopes). */
export const googleLinks = pgTable("google_links", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  /** encrypted refresh token */
  refreshEnc: text("refresh_enc").notNull(),
  scopes: text("scopes").notNull().default(""),
  lastError: text("last_error"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("google_links_owner_email_idx").on(t.ownerId, t.email)]);

/**
 * A Google account a user connected to manage Google Business Profiles (scope business.manage).
 * `invited`: the client connected it through the user's invite link, not the user.
 */
export const gbpConnections = pgTable("gbp_connections", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  googleEmail: text("google_email").notNull(),
  /** encrypted refresh token */
  refreshEnc: text("refresh_enc").notNull(),
  scopes: text("scopes").notNull().default(""),
  invited: boolean("invited").notNull().default(false),
  /** the last time Google refused the sign-in: the account must be connected again */
  lastError: text("last_error"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("gbp_connections_owner_email_idx").on(t.ownerId, t.googleEmail)]);

/** A Business Profile location the user ticked: joined to a business (gmb_clients) by its Place ID. */
export const gbpLocations = pgTable("gbp_locations", {
  id: id(),
  connectionId: uuid("connection_id").notNull().references(() => gbpConnections.id, { onDelete: "cascade" }),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** accounts/123 */
  accountName: text("account_name").notNull(),
  /** locations/456 */
  locationName: text("location_name").notNull(),
  clientId: uuid("client_id").references(() => gmbClients.id, { onDelete: "set null" }),
  placeId: text("place_id").notNull().default(""),
  title: text("title").notNull(),
  /** unticked: kept so the list can say "Removed" and offer Add back */
  removedAt: ts("removed_at"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("gbp_locations_owner_location_idx").on(t.ownerId, t.locationName), index("gbp_locations_client_idx").on(t.clientId)]);

/** A user's client invite link: the link carries this nonce, so making a new link ends the old one. */
export const gbpInvites = pgTable("gbp_invites", {
  ownerId: uuid("owner_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  nonce: text("nonce").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
});

// ---------- Birdeye view (/gmb/birdeye) ----------

/** A user's group of businesses ("AU clients"). Deleting one leaves its businesses, in no workspace. */
export const gmbWorkspaces = pgTable("gmb_workspaces", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("gmb_workspaces_owner_name_idx").on(t.ownerId, sql`lower(${t.name})`)]);

/** Which workspace a business is in: one at most. */
export const gmbWorkspaceItems = pgTable("gmb_workspace_items", {
  clientId: uuid("client_id").primaryKey().references(() => gmbClients.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id").notNull().references(() => gmbWorkspaces.id, { onDelete: "cascade" }),
}, (t) => [index("gmb_workspace_items_workspace_idx").on(t.workspaceId)]);

/** A user's saved filters of the Birdeye view. */
export const birdeyeFilters = pgTable("birdeye_filters", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  filters: jsonb("filters").$type<SavedFilter[]>().notNull().default([]),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** What Google says about a connected profile, looked at every hour. */
export const gbpHealth = pgTable("gbp_health", {
  clientId: uuid("client_id").primaryKey().references(() => gmbClients.id, { onDelete: "cascade" }),
  /** the profile these numbers are of: another one starts afresh */
  locationName: text("location_name").notNull(),
  status: text("status").$type<GoogleStatus>(),
  since: ts("since"),
  /** a status seen once that still has to be seen again before it counts */
  seen: text("seen").$type<GoogleStatus>(),
  checkedAt: ts("checked_at"),
  /** the last time the daily numbers were read */
  numbersAt: ts("numbers_at"),
  nextAt: ts("next_at").notNull().defaultNow(),
  /** the last alert about falling numbers */
  droppedAt: ts("dropped_at"),
  error: text("error").notNull().default(""),
}, (t) => [index("gbp_health_next_idx").on(t.nextAt)]);

/** Google's numbers of a connected profile, a row a day. */
export const gbpDaily = pgTable("gbp_daily", {
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  day: date("day", { mode: "string" }).notNull(),
  search: integer("search").notNull().default(0),
  maps: integer("maps").notNull().default(0),
  calls: integer("calls").notNull().default(0),
  website: integer("website").notNull().default(0),
  directions: integer("directions").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.clientId, t.day] })]);

/** What happened to a connected profile on Google. */
export const gbpAlerts = pgTable("gbp_alerts", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  kind: text("kind").$type<AlertKind>().notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("gbp_alerts_client_idx").on(t.clientId, t.createdAt)]);

// ---------- Reviews inbox (/gmb/reviews) ----------
// Everything hangs off the business (gmb_clients), so whoever owns the business owns its reviews.

/** One row per business whose reviews are read: where they come from, Google's totals, and the autopilot. */
export const gmbReviewInboxes = pgTable("gmb_review_inboxes", {
  clientId: uuid("client_id").primaryKey().references(() => gmbClients.id, { onDelete: "cascade" }),
  /** google = the connected profile; extension = read from Google Maps in the user's browser */
  source: text("source").$type<ReviewSource>().notNull(),
  averageRating: real("average_rating"),
  /** how many reviews Google says there are; more than the saved ones when only the newest were read */
  total: integer("total"),
  trackingSince: ts("tracking_since").notNull().defaultNow(),
  lastReadAt: ts("last_read_at"),
  /** the last time every review was read: only then can a missing one be called deleted */
  fullReadAt: ts("full_read_at"),
  lastError: text("last_error").notNull().default(""),
  auto: jsonb("auto").$type<Partial<AutoReply>>().notNull().default({}),
  /** when the autopilot was switched on: older reviews are never answered by it */
  autoSince: ts("auto_since"),
  /** the mailbox the approval emails go out from */
  mailboxId: uuid("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  digestAt: ts("digest_at"),
});

export const gmbReviews = pgTable("gmb_reviews", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  source: text("source").$type<ReviewSource>().notNull(),
  /** Google's review name (accounts/…/reviews/…), or the review's id on the Maps page */
  key: text("key").notNull(),
  reviewer: text("reviewer").notNull().default(""),
  photo: text("photo").notNull().default(""),
  /** 1 to 5; 0 when Google did not say */
  stars: integer("stars").notNull().default(0),
  comment: text("comment").notNull().default(""),
  reviewedAt: ts("reviewed_at"),
  /** false: worked out from "3 weeks ago" */
  dateExact: boolean("date_exact").notNull().default(true),
  googleUpdatedAt: ts("google_updated_at"),
  reply: text("reply").notNull().default(""),
  replyAt: ts("reply_at"),
  replyState: text("reply_state").$type<ReplyState>().notNull().default(""),
  replyReason: text("reply_reason").notNull().default(""),
  replyUrl: text("reply_url").notNull().default(""),
  history: jsonb("history").$type<ReviewVersion[]>().notNull().default([]),
  editedAt: ts("edited_at"),
  deletedAt: ts("deleted_at"),
  firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("gmb_reviews_client_key_idx").on(t.clientId, t.source, t.key), index("gmb_reviews_client_at_idx").on(t.clientId, t.reviewedAt), index("gmb_reviews_at_idx").on(t.reviewedAt.desc().nullsLast())]);

/** A reply written for a review that waits for a person, or that the autopilot posted. One per review. */
export const gmbReviewDrafts = pgTable("gmb_review_drafts", {
  id: id(),
  reviewId: uuid("review_id").notNull().references(() => gmbReviews.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  status: text("status").$type<DraftStatus>().notNull().default("writing"),
  /** the replies to choose from; the first is the one shown in the app */
  options: jsonb("options").$type<string[]>().notNull().default([]),
  /** why it waits for a person */
  reason: text("reason").notNull().default(""),
  error: text("error").notNull().default(""),
  /** written by the autopilot, not asked for by a person */
  auto: boolean("auto").notNull().default(true),
  emailedAt: ts("emailed_at"),
  createdAt: createdAt(),
  decidedAt: ts("decided_at"),
}, (t) => [uniqueIndex("gmb_review_drafts_review_idx").on(t.reviewId), index("gmb_review_drafts_client_idx").on(t.clientId, t.status)]);

export const gmbReplyTemplates = pgTable("gmb_reply_templates", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** the star ratings it is for */
  stars: jsonb("stars").$type<number[]>().notNull().default([]),
  text: text("text").notNull(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("gmb_reply_templates_client_idx").on(t.clientId)]);

/** Pictures for Google posts, kept small. `token` is the public address (/r/post-photo/<token>) Google fetches. */
export const gmbPhotos = pgTable("gmb_photos", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  token: text("token").notNull().unique(),
  /** JPEG, at most 1,200 pixels wide */
  data: bytea("data").notNull(),
  bytes: integer("bytes").notNull(),
  source: text("source").$type<PhotoSource>().notNull(),
  /** the photo's name on Google, so it is copied once */
  googleName: text("google_name").notNull().default(""),
  /** in the business's own photos, which the plan uses in turn; other pictures go when no post uses them */
  library: boolean("library").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("gmb_photos_client_idx").on(t.clientId, t.createdAt)]);

/** Google posts: written by hand, made from a review, or written by the plan. */
export const gmbPosts = pgTable("gmb_posts", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  reviewId: uuid("review_id").references(() => gmbReviews.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  source: text("source").$type<PostSource>().notNull().default("manual"),
  text: text("text").notNull(),
  topic: text("topic").notNull().default(""),
  /** the picture drawn from a review; `photoId` wins when both are set */
  image: jsonb("image").$type<PostImage>(),
  photoId: uuid("photo_id").references(() => gmbPhotos.id, { onDelete: "set null" }),
  cta: text("cta").$type<Cta>().notNull().default("none"),
  ctaUrl: text("cta_url").notNull().default(""),
  /** set for an event or an offer */
  happening: jsonb("happening").$type<Happening>(),
  /** empty: a draft without a day */
  scheduledAt: ts("scheduled_at"),
  /** the plan still has to make an AI picture for it */
  pictureDue: boolean("picture_due").notNull().default(false),
  /** the day of the plan this post was written for: a day is written once */
  planDay: date("plan_day", { mode: "string" }),
  /** due = its time came but the profile is not connected: the user puts it up by hand; writing = the plan is on it */
  status: text("status").$type<PostStatus>().notNull().default("scheduled"),
  googleName: text("google_name").notNull().default(""),
  error: text("error").notNull().default(""),
  /** the client's answer on the approval page */
  approvedAt: ts("approved_at"),
  returnedAt: ts("returned_at"),
  returnReason: text("return_reason").notNull().default(""),
  postedAt: ts("posted_at"),
  createdAt: createdAt(),
}, (t) => [index("gmb_posts_client_idx").on(t.clientId, t.scheduledAt), index("gmb_posts_due_idx").on(t.status, t.scheduledAt), uniqueIndex("gmb_posts_plan_day_idx").on(t.clientId, t.planDay)]);

/** Auto posting of one business. A row is made the first time its calendar opens. */
export const gmbPostPlans = pgTable("gmb_post_plans", {
  clientId: uuid("client_id").primaryKey().references(() => gmbClients.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  /** set up at least once */
  saved: boolean("saved").notNull().default(false),
  timezone: text("timezone").notNull(),
  days: jsonb("days").$type<number[]>().notNull().default([2, 5]),
  monthly: boolean("monthly").notNull().default(false),
  hour: integer("hour").notNull().default(10),
  topics: jsonb("topics").$type<Topic[]>().notNull().default([]),
  imageMode: text("image_mode").$type<ImageMode>().notNull().default("none"),
  cta: text("cta").$type<Plan["cta"]>().notNull().default("none"),
  approve: boolean("approve").notNull().default(true),
  /** days the user took out */
  skipped: jsonb("skipped").$type<string[]>().notNull().default([]),
  /** when the plan looks for open days again */
  nextFillAt: ts("next_fill_at"),
  lastError: text("last_error").notNull().default(""),
  createdAt: createdAt(),
});

/** The link a client opens to approve one month of posts. A new link for the same month turns the old one off. */
export const gmbPostApprovals = pgTable("gmb_post_approvals", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  token: text("token").notNull().unique(),
  /** YYYY-MM in the business's time zone */
  month: text("month").notNull(),
  email: text("email").notNull().default(""),
  note: text("note").notNull().default(""),
  openedAt: ts("opened_at"),
  emailedAt: ts("emailed_at"),
  /** the team was told that every post has an answer */
  finishedAt: ts("finished_at"),
  offAt: ts("off_at"),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
}, (t) => [index("gmb_post_approvals_client_idx").on(t.clientId, t.month)]);

// ---------- Get reviews (/gmb/get-reviews) ----------
// Asking a business's customers for a Google review. Everything belongs to the business, so to the user who added it.

/** One business's settings. A row is made the first time its page opens. */
export const gmbReviewAsks = pgTable("gmb_review_asks", {
  clientId: uuid("client_id").primaryKey().references(() => gmbClients.id, { onDelete: "cascade" }),
  /** the automation: emails each customer on its own after the job */
  enabled: boolean("enabled").notNull().default(false),
  waitDays: integer("wait_days").notNull().default(1),
  reminder: boolean("reminder").notNull().default(true),
  reminderDays: integer("reminder_days").notNull().default(4),
  dailyCap: integer("daily_cap").notNull().default(50),
  timezone: text("timezone").notNull(),
  logoUrl: text("logo_url").notNull().default(""),
  replyTo: text("reply_to").notNull().default(""),
  mailboxId: uuid("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  /** the secret part of the address other tools (Zapier) send customers to */
  hookToken: text("hook_token").unique(),
  /** the address of the public request page, /r/ask/<token> */
  pageToken: text("page_token").notNull().unique(),
  /** why the automation is not sending, for the user */
  lastError: text("last_error").notNull().default(""),
  createdAt: createdAt(),
});

export const gmbReviewCustomers = pgTable("gmb_review_customers", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** lower case */
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  timezone: text("timezone").notNull().default(""),
  source: text("source").$type<CustomerSource>().notNull(),
  /** empty: the job is not done yet */
  jobDate: date("job_date", { mode: "string" }),
  status: text("status").$type<CustomerStatus>().notNull().default("new"),
  /** when the automation sends the next email (first or reminder); empty while it is off or nothing is left to send */
  nextAt: ts("next_at"),
  attempts: integer("attempts").notNull().default(0),
  askedAt: ts("asked_at"),
  remindedAt: ts("reminded_at"),
  /** the review that is likely theirs */
  reviewer: text("reviewer").notNull().default(""),
  reviewedAt: ts("reviewed_at"),
  error: text("error").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("gmb_review_customers_email_idx").on(t.clientId, t.email), index("gmb_review_customers_due_idx").on(t.nextAt)]);

/** Every request that went out: emails (also in `messages`), and texts and WhatsApp messages opened from the page. */
export const gmbReviewRequests = pgTable("gmb_review_requests", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").references(() => gmbReviewCustomers.id, { onDelete: "set null" }),
  sentBy: uuid("sent_by").references(() => users.id, { onDelete: "set null" }),
  channel: text("channel").$type<ReviewAskChannel>().notNull(),
  reminder: boolean("reminder").notNull().default(false),
  /** sent by the automation */
  auto: boolean("auto").notNull().default(false),
  name: text("name").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  status: text("status").$type<"sending" | "sent" | "failed">().notNull(),
  error: text("error").notNull().default(""),
  messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
  /** the review that is likely theirs; the name and date stay when the saved review is gone */
  reviewId: uuid("review_id").references(() => gmbReviews.id, { onDelete: "set null" }),
  reviewer: text("reviewer").notNull().default(""),
  reviewedAt: ts("reviewed_at"),
  /** taken off the log by the user; still counts for the limits */
  hidden: boolean("hidden").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("gmb_review_requests_client_idx").on(t.clientId, t.createdAt), index("gmb_review_requests_message_idx").on(t.messageId)]);

/** Private notes customers left on the request page. */
export const gmbReviewNotes = pgTable("gmb_review_notes", {
  id: id(),
  clientId: uuid("client_id").notNull().references(() => gmbClients.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  name: text("name").notNull().default(""),
  contact: text("contact").notNull().default(""),
  note: text("note").notNull(),
  readAt: ts("read_at"),
  createdAt: createdAt(),
}, (t) => [index("gmb_review_notes_client_idx").on(t.clientId, t.createdAt)]);

// ---------- Link Building ----------
// Campaigns of the Link Building wizard. Kept apart from `campaigns`, which the email sending engine works through.
/** A user submits a draft; an admin reviews it, approves or rejects it, and starts it. */
export type LinkCampaignStatus = "draft" | "submitted" | "review" | "approved" | "rejected" | "active" | "paused" | "completed";
export type LinkModuleKind = "citation" | "niche" | "city";
/** What a user asks for once a campaign is submitted. An approved improvement lets them edit it; only an admin deletes it. */
export type LinkRequestKind = "improvement" | "deletion";
/** An approved improvement stays open until it is completed; an approved deletion is carried out at once. Closed: the campaign was deleted before the request was dealt with. */
export type LinkRequestStatus = "pending" | "approved" | "rejected" | "completed" | "closed";
export type LinkAnchorType = "primary" | "generic" | "branded" | "partial";
/** Links a month and credits for one link, for each module. */
export type LinkRates = Record<LinkModuleKind, { limit: number; credits: number }>;

export const linkCampaigns = pgTable("link_campaigns", {
  id: id(),
  /** the short campaign ID people see, as LB-12 */
  number: integer("number").generatedAlwaysAsIdentity().notNull(),
  name: text("name").notNull(),
  /** false while the name follows the business name */
  customName: boolean("custom_name").notNull().default(false),
  status: text("status").$type<LinkCampaignStatus>().notNull().default("draft"),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  businessName: text("business_name").notNull().default(""),
  website: text("website").notNull().default(""),
  city: text("city").notNull().default(""),
  /** everything entered in Business Setup */
  business: jsonb("business").$type<BusinessSetup>().notNull(),
  /** the city the "not in our network" question was answered for, and whether it was asked for */
  cityAsked: text("city_asked"),
  cityRequested: boolean("city_requested").notNull().default(false),
  durationMonths: integer("duration_months").notNull().default(1),
  /** planned links, and the credits for all of them */
  links: integer("links").notNull().default(0),
  credits: integer("credits").notNull().default(0),
  /** the rates the campaign was launched with; later changes in Settings do not touch it */
  rates: jsonb("rates").$type<LinkRates>(),
  /** started before links were paid one by one: all of its credits were used at the start */
  prepaid: boolean("prepaid").notNull().default(false),
  startDate: date("start_date"),
  /** last sent for approval, and the admin who reviewed it last */
  submittedAt: ts("submitted_at"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: ts("reviewed_at"),
  /** why it was rejected; the user reads this */
  rejectReason: text("reject_reason").notNull().default(""),
  launchedAt: ts("launched_at"),
  completedAt: ts("completed_at"),
  /** goes up with every save, so two people cannot overwrite each other unseen */
  revision: integer("revision").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("link_campaigns_status_idx").on(t.status, t.createdAt),
  index("link_campaigns_owner_idx").on(t.ownerId),
  uniqueIndex("link_campaigns_number_uq").on(t.number),
  check("link_campaigns_status_ck", sql`${t.status} in ('draft', 'submitted', 'review', 'approved', 'rejected', 'active', 'paused', 'completed')`),
  check("link_campaigns_numbers_ck", sql`${t.durationMonths} between 1 and 12 and ${t.links} >= 0 and ${t.credits} >= 0`),
  check("link_campaigns_launched_ck", sql`${t.status} in ('draft', 'submitted', 'review', 'approved', 'rejected') or (${t.launchedAt} is not null and ${t.startDate} is not null and ${t.rates} is not null)`),
]);

/** The timeline: one row for each month of a campaign. */
export const linkMonths = pgTable("link_months", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => linkCampaigns.id, { onDelete: "cascade" }),
  position: integer("position").notNull(), // 1 = first month
  dripDays: integer("drip_days").notNull().default(0),
}, (t) => [
  uniqueIndex("link_months_position_uq").on(t.campaignId, t.position),
  check("link_months_numbers_ck", sql`${t.position} between 1 and 12 and ${t.dripDays} between 0 and 30`),
]);

/** A page that blog links go to: the main page as set for one month, or a service page of the whole campaign (no month). */
export const linkTargets = pgTable("link_targets", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => linkCampaigns.id, { onDelete: "cascade" }),
  monthId: uuid("month_id").references(() => linkMonths.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(0),
  name: text("name").notNull().default(""),
  /** null = follows the website of the business */
  url: text("url"),
  keywordsTyped: boolean("keywords_typed").notNull().default(false),
  keywordRound: integer("keyword_round").notNull().default(0),
}, (t) => [
  index("link_targets_campaign_idx").on(t.campaignId, t.position),
  uniqueIndex("link_targets_month_uq").on(t.monthId),
]);

/** Keywords and share of one anchor type of a target. */
export const linkAnchors = pgTable("link_anchors", {
  targetId: uuid("target_id").notNull().references(() => linkTargets.id, { onDelete: "cascade" }),
  type: text("type").$type<LinkAnchorType>().notNull(),
  percent: integer("percent").notNull(),
  keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
}, (t) => [
  primaryKey({ columns: [t.targetId, t.type] }),
  check("link_anchors_type_ck", sql`${t.type} in ('primary', 'generic', 'branded', 'partial')`),
  check("link_anchors_percent_ck", sql`${t.percent} between 0 and 100`),
]);

/** A module placed in a month. Citations have no target: they always go to the main website. */
export const linkModules = pgTable("link_modules", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => linkCampaigns.id, { onDelete: "cascade" }),
  monthId: uuid("month_id").notNull().references(() => linkMonths.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").references(() => linkTargets.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  kind: text("kind").$type<LinkModuleKind>().notNull(),
  quantity: integer("quantity").notNull(),
  delayDays: integer("delay_days").notNull().default(0),
}, (t) => [
  index("link_modules_campaign_idx").on(t.campaignId),
  uniqueIndex("link_modules_position_uq").on(t.monthId, t.position),
  index("link_modules_target_idx").on(t.targetId),
  check("link_modules_kind_ck", sql`${t.kind} in ('citation', 'niche', 'city')`),
  check("link_modules_numbers_ck", sql`${t.quantity} > 0 and ${t.delayDays} between 0 and 29`),
  check("link_modules_target_ck", sql`(${t.kind} = 'citation') = (${t.targetId} is null)`),
]);

/**
 * Links, one row each. `plan`: written at launch, with the page and anchor text it should use.
 * `manual`: added by hand on My Links; it costs no credits and does not count towards the campaign's plan.
 */
export const linkActivities = pgTable("link_activities", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => linkCampaigns.id, { onDelete: "cascade" }),
  moduleId: uuid("module_id").references(() => linkModules.id, { onDelete: "set null" }),
  source: text("source").$type<"plan" | "manual">().notNull().default("plan"),
  /** month of the plan; manual links have none */
  month: integer("month"),
  kind: text("kind").$type<LinkModuleKind>().notNull(),
  dueOn: date("due_on").notNull(),
  targetUrl: text("target_url").notNull(),
  anchorType: text("anchor_type").$type<LinkAnchorType>(),
  anchorText: text("anchor_text"),
  status: text("status").$type<"planned" | "posted">().notNull().default("planned"),
  postedUrl: text("posted_url"),
  postedAt: ts("posted_at"),
  postedBy: uuid("posted_by").references(() => users.id, { onDelete: "set null" }),
  title: text("title").notNull().default(""),
  imageId: uuid("image_id").references(() => linkMedia.id, { onDelete: "set null" }),
  /** the last look at the published page: is it there, and does it link to the target? */
  health: text("health").$type<"ok" | "warning" | "broken">(),
  pageCheck: jsonb("page_check").$type<PageCheck>(),
  checkedAt: ts("checked_at"),
  /** set while a published link is marked as lost: the page or the link is gone */
  lostAt: ts("lost_at"),
  /** a screenshot that shows the published link */
  proofId: uuid("proof_id").references(() => linkMedia.id, { onDelete: "set null" }),
}, (t) => [
  index("link_activities_campaign_idx").on(t.campaignId, t.month, t.dueOn),
  index("link_activities_due_idx").on(t.status, t.dueOn),
  index("link_activities_module_idx").on(t.moduleId),
  check("link_activities_status_ck", sql`${t.status} in ('planned', 'posted') and (${t.status} = 'posted') = (${t.postedAt} is not null)`),
  check("link_activities_kind_ck", sql`${t.kind} in ('citation', 'niche', 'city')`),
  index("link_activities_posted_idx").on(t.status, t.postedAt),
  index("link_activities_image_idx").on(t.imageId),
  index("link_activities_proof_idx").on(t.proofId),
  check("link_activities_lost_ck", sql`${t.lostAt} is null or ${t.status} = 'posted'`),
  // hashed, because two long addresses do not fit in an index entry
  uniqueIndex("link_activities_manual_uq").on(t.campaignId, sql`md5(${t.postedUrl} || ' ' || ${t.targetUrl} || ' ' || coalesce(${t.anchorText}, ''))`).where(sql`${t.source} = 'manual'`),
  check("link_activities_source_ck", sql`${t.source} = 'manual' or (${t.source} = 'plan' and ${t.month} is not null)`),
  check("link_activities_health_ck", sql`${t.health} in ('ok', 'warning', 'broken')`),
]);

/** What happened to a campaign, newest last. */
export const linkHistory = pgTable("link_history", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  campaignId: uuid("campaign_id").notNull().references(() => linkCampaigns.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind").$type<"created" | "saved" | "launched" | "paused" | "resumed" | "posted" | "reopened" | "completed" | "added" | "edited" | "removed" | "submitted" | "review" | "approved" | "rejected" | "lost" | "live" | "proof" | "report" | "request">().notNull(),
  text: text("text").notNull(),
  createdAt: createdAt(),
}, (t) => [index("link_history_campaign_idx").on(t.campaignId, t.createdAt)]);

/** What users ask of the admins for a campaign. A request outlives its campaign, so the user still sees how it ended. */
export const linkRequests = pgTable("link_requests", {
  id: id(),
  /** null once the campaign is deleted; its number and name are kept here */
  campaignId: uuid("campaign_id").references(() => linkCampaigns.id, { onDelete: "set null" }),
  campaignNumber: integer("campaign_number").notNull(),
  campaignName: text("campaign_name").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind").$type<LinkRequestKind>().notNull(),
  /** what to improve, or why to delete */
  message: text("message").notNull(),
  status: text("status").$type<LinkRequestStatus>().notNull().default("pending"),
  /** the admin's answer; the user reads this */
  reply: text("reply").notNull().default(""),
  decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: ts("decided_at"),
  completedAt: ts("completed_at"),
  createdAt: createdAt(),
}, (t) => [
  index("link_requests_user_idx").on(t.userId, t.createdAt),
  index("link_requests_status_idx").on(t.status, t.createdAt),
  index("link_requests_campaign_idx").on(t.campaignId),
  // one waiting request of each kind for a campaign
  uniqueIndex("link_requests_pending_uq").on(t.campaignId, t.kind).where(sql`${t.status} = 'pending'`),
  check("link_requests_kind_ck", sql`${t.kind} in ('improvement', 'deletion')`),
  check("link_requests_status_ck", sql`${t.status} in ('pending', 'approved', 'rejected', 'closed') or (${t.status} = 'completed' and ${t.kind} = 'improvement')`),
]);

/** The credits of one user, which nobody else can use: their monthly package, card and automatic top-up. One account (HOUSE in
 *  credit-accounts.ts) is the workspace's own, for the work of removed users. The balance itself is the sum of link_credits. */
export const creditAccounts = pgTable("credit_accounts", {
  id: id(),
  /** null for the workspace's own, and once the user is removed: the transactions stay */
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }).unique(),
  /** the monthly package, as it was when the user picked it; null without one */
  package: jsonb("package").$type<Held>(),
  /** the smaller package that takes its place at the next payment */
  next: jsonb("next").$type<Held>(),
  /** the saved card is charged again at paid_until */
  renews: boolean("renews").notNull().default(false),
  paidUntil: ts("paid_until"),
  /** the months of the package count from here */
  anchor: timestamp("anchor", { withTimezone: true }).notNull().defaultNow(),
  /** monthly credits are given at its start, and what is left of them ends with it */
  periodStart: timestamp("period_start", { withTimezone: true }).notNull().defaultNow(),
  periodEnd: timestamp("period_end", { withTimezone: true }).notNull().defaultNow(),
  auto: jsonb("auto").$type<AutoTopUp>().notNull(),
  /** the customer and the saved card at Stripe */
  customer: text("customer"),
  card: jsonb("card").$type<{ method: string; last4: string; network: string; expires: string }>(),
  createdAt: createdAt(),
}, (t) => [index("credit_accounts_paid_idx").on(t.paidUntil)]);

/** topup: added by an admin; purchase: paid for; bonus: came with a purchase; auto: added by the automatic top-up; removal: taken away by an admin;
 *  usage and refund: a published link, an audit or a map scan, and what came back; monthly and expired: the credits of a month, and what was left
 *  of them at its end; reversal: taken back because the payment was */
export type LinkCreditKind = "topup" | "purchase" | "bonus" | "auto" | "removal" | "usage" | "refund" | "monthly" | "expired" | "reversal";
/** Credits added (+) and used (-). The balance of an account is their sum, for each unit. */
export const linkCredits = pgTable("link_credits", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  accountId: uuid("account_id").notNull().references(() => creditAccounts.id),
  unit: text("unit").$type<CreditUnit>().notNull().default("link"),
  /** month: given for this month, used first and gone at its end; pack: bought or added, these never end */
  pool: text("pool").$type<"month" | "pack">().notNull().default("pack"),
  kind: text("kind").$type<LinkCreditKind>().notNull(),
  amount: integer("amount").notNull(),
  note: text("note").notNull(),
  /** the order that was paid, or the link, audit or map scan that used them */
  ref: uuid("ref"),
  /** whose work used the credits, or who asked for them; kept when the campaign is deleted */
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  campaignId: uuid("campaign_id").references(() => linkCampaigns.id, { onDelete: "set null" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [
  index("link_credits_account_idx").on(t.accountId, t.unit, t.id),
  index("link_credits_campaign_idx").on(t.campaignId),
  index("link_credits_owner_idx").on(t.ownerId),
  index("link_credits_ref_idx").on(t.ref),
  check("link_credits_kind_ck", sql`${t.kind} in ('topup', 'purchase', 'bonus', 'auto', 'removal', 'usage', 'refund', 'monthly', 'expired', 'reversal')`),
  check("link_credits_unit_ck", sql`${t.unit} in ('link', 'audit', 'grid')`),
  check("link_credits_pool_ck", sql`${t.pool} in ('month', 'pack')`),
]);

/** created: Stripe waits for the payment, or the saved card waits to be charged; charging: it is being charged. */
export type CreditOrderStatus = "created" | "charging" | "paid" | "failed" | "expired";
/** What a user pays for. buy: credits; auto: the automatic top-up; package: starts or raises a monthly package; renew: the next month (or year) of it;
 *  card: saves a card on Stripe's page, no credits and nothing to pay. */
export const creditOrders = pgTable("credit_orders", {
  id: id(),
  accountId: uuid("account_id").notNull().references(() => creditAccounts.id),
  /** null when the saved card is charged by itself */
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind").$type<"buy" | "auto" | "card" | "package" | "renew">().notNull(),
  unit: text("unit").$type<CreditUnit>().notNull(),
  amount: integer("amount").notNull(),
  /** audit credits that come with it */
  bonus: integer("bonus").notNull().default(0),
  /** the package that is paid. `from`: the one it takes the place of at once; `until`: until when that one, or the one that is renewed, was paid.
   *  `term`, once it was given: when that package began, until when this payment made it last, and the package from `before` a change */
  detail: jsonb("detail").$type<{ package: Held; from?: string; until?: string; term?: { anchor: string; to: string; before?: Held } }>(),
  /** what is paid, after the promo code */
  price: numeric("price", { precision: 12, scale: 2, mode: "number" }).notNull(),
  currency: text("currency").notNull(),
  promo: text("promo").notNull().default(""),
  status: text("status").$type<CreditOrderStatus>().notNull().default("created"),
  /** Stripe's page for it (cs_…) */
  stripeSession: text("stripe_session").unique(),
  /** Stripe's payment (pi_…) */
  stripePayment: text("stripe_payment").unique(),
  /** what was paid back, also after a dispute */
  refunded: numeric("refunded", { precision: 12, scale: 2, mode: "number" }).notNull().default(0),
  /** the address of Stripe's receipt */
  receipt: text("receipt").notNull().default(""),
  error: text("error").notNull().default(""),
  /** when Stripe was last asked about it */
  checkedAt: ts("checked_at"),
  paidAt: ts("paid_at"),
  createdAt: createdAt(),
}, (t) => [
  index("credit_orders_status_idx").on(t.status, t.createdAt),
  index("credit_orders_user_idx").on(t.userId, t.createdAt),
  index("credit_orders_account_idx").on(t.accountId, t.createdAt),
  // the saved card of a user is charged for one thing of each kind at a time
  uniqueIndex("credit_orders_charge_uq").on(t.accountId, t.kind).where(sql`${t.kind} in ('auto', 'renew') and ${t.status} in ('created', 'charging')`),
  check("credit_orders_kind_ck", sql`${t.kind} in ('buy', 'auto', 'card', 'package', 'renew')`),
  check("credit_orders_unit_ck", sql`${t.unit} in ('link', 'audit', 'grid')`),
  check("credit_orders_status_ck", sql`${t.status} in ('created', 'charging', 'paid', 'failed', 'expired')`),
  check("credit_orders_amount_ck", sql`${t.amount} >= 0 and ${t.bonus} >= 0 and ${t.price} >= 0`),
]);

export type LinkCreditAskStatus = "pending" | "approved" | "declined" | "cancelled";
/** Credits a user asked for on the Credits page. An admin approves them, which adds them to their balance, or declines. */
export const linkCreditAsks = pgTable("link_credit_asks", {
  id: id(),
  /** the account that gets them */
  accountId: uuid("account_id").notNull().references(() => creditAccounts.id),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  unit: text("unit").$type<CreditUnit>().notNull().default("link"),
  amount: integer("amount").notNull(),
  /** what the page showed as the price at that time; null when none was set */
  price: numeric("price", { precision: 12, scale: 2, mode: "number" }),
  currency: text("currency").notNull(),
  note: text("note").notNull().default(""),
  status: text("status").$type<LinkCreditAskStatus>().notNull().default("pending"),
  /** why it was declined; the user reads this */
  reason: text("reason").notNull().default(""),
  decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: ts("decided_at"),
  createdAt: createdAt(),
}, (t) => [
  index("link_credit_asks_user_idx").on(t.userId, t.createdAt),
  index("link_credit_asks_status_idx").on(t.status, t.createdAt),
  check("link_credit_asks_amount_ck", sql`${t.amount} > 0`),
  check("link_credit_asks_unit_ck", sql`${t.unit} in ('link', 'audit', 'grid')`),
  check("link_credit_asks_status_ck", sql`${t.status} in ('pending', 'approved', 'declined', 'cancelled')`),
]);

/** Uploaded images: the logo and gallery of Business Setup, images added for links on My Links, and proof of published links. */
export const linkMedia = pgTable("link_media", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => linkCampaigns.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"logo" | "gallery" | "link" | "proof">().notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  alt: text("alt").notNull().default(""),
  width: integer("width"),
  height: integer("height"),
  /** finds the same image uploaded twice */
  sha256: text("sha256"),
  createdAt: createdAt(),
}, (t) => [
  index("link_media_campaign_idx").on(t.campaignId, t.createdAt),
  check("link_media_kind_ck", sql`${t.kind} in ('logo', 'gallery', 'link', 'proof')`),
]);

/** CSV reports of a campaign: its links as they were when an admin generated the report. Users get a report once it is published. */
export const linkReports = pgTable("link_reports", {
  id: id(),
  campaignId: uuid("campaign_id").notNull().references(() => linkCampaigns.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** the lines of the file, the headings first */
  rows: jsonb("rows").$type<string[][]>().notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  publishedBy: uuid("published_by").references(() => users.id, { onDelete: "set null" }),
  publishedAt: ts("published_at"),
}, (t) => [index("link_reports_campaign_idx").on(t.campaignId, t.createdAt)]);

// ---------- Rank alerts ----------

/** A website whose Google positions PitchGix follows, read from the owner's Search Console. */
export const rankTrackers = pgTable("rank_trackers", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** the Google account it reads with; null = disconnected */
  linkId: uuid("link_id").references(() => googleLinks.id, { onDelete: "set null" }),
  /** the property as Search Console names it: sc-domain:example.com or https://example.com/ */
  property: text("property").notNull(),
  /** the user's own name for it; "" = the website's address. Needed to follow the same website twice. */
  name: text("name").notNull().default(""),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  /** the business this website belongs to: puts its map scans next to the website's positions */
  clientId: uuid("client_id").references(() => gmbClients.id, { onDelete: "set null" }),
  /** words that make a search a brand search; null = suggested from the names */
  brandWords: jsonb("brand_words").$type<string[]>(),
  /** city and area words that make a search a local one; null = suggested from the business */
  areaWords: jsonb("area_words").$type<string[]>(),
  /** three small letters as Google writes them; "" = every country */
  country: text("country").notNull().default(""),
  /** MOBILE or DESKTOP; "" = all */
  device: text("device").$type<Device>().notNull().default(""),
  rules: jsonb("rules").$type<RuleSet>().notNull(),
  threshold: integer("threshold").notNull().default(5),
  channels: jsonb("channels").$type<Channels>().notNull(),
  /** the Monday the next weekly summary goes out; null = off */
  weeklyAt: ts("weekly_at"),
  /** the client's link to the live report; null = not shared */
  shareToken: text("share_token").unique(),
  /** the last day Google has published */
  latestDay: date("latest_day"),
  nextAt: ts("next_at").notNull().defaultNow(),
  checkedAt: ts("checked_at"),
  /** the last time alerts went out: at most one email and one notification a day */
  toldAt: ts("told_at"),
  /** why the last check failed; "" = fine */
  error: text("error").notNull().default(""),
  /** why the last email or Slack message did not go out */
  sendError: text("send_error").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("rank_trackers_owner_idx").on(t.ownerId, t.createdAt), index("rank_trackers_next_idx").on(t.nextAt), uniqueIndex("rank_trackers_owner_name_uq").on(t.ownerId, t.property, t.country, t.device, t.name)]);

export const rankKeywords = pgTable("rank_keywords", {
  id: id(),
  trackerId: uuid("tracker_id").notNull().references(() => rankTrackers.id, { onDelete: "cascade" }),
  keyword: text("keyword").notNull(),
  /** the page that should rank for it; "" = none set */
  targetUrl: text("target_url").notNull().default(""),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  /** changes up to this day are handled; null = its history is not read yet */
  handledDay: date("handled_day"),
  /** its row in the table, worked out after each read, so a list never adds up months of days; null = not yet */
  line: jsonb("line").$type<Line>(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("rank_keywords_tracker_uq").on(t.trackerId, t.keyword)]);

/** One keyword on one day. A day on which Google did not show the website has no row. */
export const rankDays = pgTable("rank_days", {
  keywordId: uuid("keyword_id").notNull().references(() => rankKeywords.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  position: numeric("position", { precision: 6, scale: 2, mode: "number" }).notNull(),
  clicks: integer("clicks").notNull(),
  impressions: integer("impressions").notNull(),
  /** the pages Google showed, most views first */
  pages: jsonb("pages").$type<PageShare[]>().notNull().default([]),
}, (t) => [primaryKey({ columns: [t.keywordId, t.day] })]);

/** What to tell about a scheduled map scan. No row = nothing. */
export const rankMapRules = pgTable("rank_map_rules", {
  scheduleId: uuid("schedule_id").primaryKey().references(() => gridSchedules.id, { onDelete: "cascade" }),
  rules: jsonb("rules").$type<MapRules>().notNull(),
});

/** Every alert: from a website keyword (tracker) or from a scheduled map scan (schedule). */
export const rankAlerts = pgTable("rank_alerts", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  trackerId: uuid("tracker_id").references(() => rankTrackers.id, { onDelete: "cascade" }),
  keywordId: uuid("keyword_id").references(() => rankKeywords.id, { onDelete: "set null" }),
  scheduleId: uuid("schedule_id").references(() => gridSchedules.id, { onDelete: "set null" }),
  scanId: uuid("scan_id").references(() => gridScans.id, { onDelete: "set null" }),
  /** the website or the business */
  about: text("about").notNull(),
  keyword: text("keyword").notNull(),
  rule: text("rule").$type<RuleId | MapRuleId>().notNull(),
  /** better, worse, or neither */
  up: boolean("up"),
  text: text("text").notNull(),
  from: numeric("from_value", { precision: 6, scale: 2, mode: "number" }),
  to: numeric("to_value", { precision: 6, scale: 2, mode: "number" }),
  page: text("page").notNull().default(""),
  /** the day of the change in Google's numbers */
  day: date("day").notNull(),
  readAt: ts("read_at"),
  /** when it went out by email, Slack and the bell; null = waiting for the next message */
  sentAt: ts("sent_at"),
  createdAt: createdAt(),
}, (t) => [
  index("rank_alerts_owner_idx").on(t.ownerId, t.createdAt), index("rank_alerts_tracker_idx").on(t.trackerId, t.createdAt),
  uniqueIndex("rank_alerts_keyword_uq").on(t.keywordId, t.rule, t.day), uniqueIndex("rank_alerts_scan_uq").on(t.scanId, t.keyword, t.rule),
]);

/** What the user wrote on the charts of a website: a new page, a redesign, a campaign. */
export const rankNotes = pgTable("rank_notes", {
  id: id(),
  trackerId: uuid("tracker_id").notNull().references(() => rankTrackers.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  text: text("text").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("rank_notes_tracker_idx").on(t.trackerId, t.day)]);

/** The whole-website report as last read from Google, kept for some hours. One per website and length of time. */
export const rankReads = pgTable("rank_reads", {
  trackerId: uuid("tracker_id").notNull().references(() => rankTrackers.id, { onDelete: "cascade" }),
  days: integer("days").notNull(),
  /** country, device and words it was read with: another key = read again */
  key: text("key").notNull(),
  data: jsonb("data").$type<Overview>().notNull(),
  readAt: ts("read_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.trackerId, t.days] })]);

/** A Slack channel rank alerts go to, with what it gets. */
export const rankSlack = pgTable("rank_slack", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** encrypted webhook address */
  hookEnc: text("hook_enc").notNull(),
  /** the websites it gets; null = every website, also new ones */
  trackers: jsonb("trackers").$type<string[]>(),
  /** the alerts it gets */
  rules: jsonb("rules").$type<RuleId[]>().notNull(),
  maps: boolean("maps").notNull().default(true),
  weekly: boolean("weekly").notNull().default(true),
  paused: boolean("paused").notNull().default(false),
  /** messages in a row that Slack did not take; at 5 it pauses itself */
  fails: integer("fails").notNull().default(0),
  error: text("error").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("rank_slack_owner_idx").on(t.ownerId, t.createdAt)]);

/** One switch for every rank email of a user. No row = on. */
export const rankPrefs = pgTable("rank_prefs", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  email: boolean("email").notNull().default(true),
});

// ---------- Inbox: folders, labels, drafts, files ----------
// New tables only: until they are in the database the inbox works without these features (src/lib/webmail/ready.ts).

/** What the user did with a conversation (one per contact, so it belongs to the contact's owner). No row = nothing. Archived is contacts.inbox_done_at. */
export const mailThreads = pgTable("mail_threads", {
  contactId: uuid("contact_id").primaryKey().references(() => contacts.id, { onDelete: "cascade" }),
  starredAt: ts("starred_at"),
  /** null = the AI's priority decides */
  important: boolean("important"),
  snoozedUntil: ts("snoozed_until"),
  snoozedAt: ts("snoozed_at"),
  spamAt: ts("spam_at"),
  /** a newer reply brings it back */
  trashedAt: ts("trashed_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("mail_threads_snoozed_idx").on(t.snoozedUntil)]);

/** A user's own labels. "Clients/Acme" is shown inside "Clients". */
export const mailLabels = pgTable("mail_labels", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull().default("gray"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("mail_labels_owner_name_uq").on(t.ownerId, sql`lower(${t.name})`)]);

export const mailThreadLabels = pgTable("mail_thread_labels", {
  contactId: uuid("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  labelId: uuid("label_id").notNull().references(() => mailLabels.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.contactId, t.labelId] }), index("mail_thread_labels_label_idx").on(t.labelId)]);

export type DraftOptions = {
  mode: "new" | "reply" | "forward";
  /** the email that is answered or forwarded: a reply PitchGix keeps, one it sent, or one of the owner's other Gmail emails */
  source?: { kind: "in" | "out" | "box"; id: string };
  /** false = without the mailbox signature */
  signature: boolean;
  plain: boolean;
  /** saved replies used in it */
  used: string[];
  /** shows whether it was opened and which link was clicked; not set = as in the workspace settings */
  track?: boolean;
  /** it began as a draft in the mailbox itself: that email (box_mails), which goes to the trash once this one is sent or discarded */
  from?: string;
  /** the answered email is already quoted in the text */
  quoted?: boolean;
  /** set: it goes to many people, each gets an email of their own. `to` then holds pasted addresses. */
  bulk?: BulkOptions;
};
export type BulkOptions = {
  kind: CampaignKind; lists: string[]; mailboxes: string[];
  /** emails to people who have not answered, `days` after the one before */
  follow: { days: number; text: string }[];
  unsubscribe: boolean;
};

/** An email being written, or waiting to go out. Its id becomes the id of the sent email. */
export const mailDrafts = pgTable("mail_drafts", {
  id: uuid("id").primaryKey(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mailboxId: uuid("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  to: text("to_line").notNull().default(""),
  cc: text("cc_line").notNull().default(""),
  bcc: text("bcc_line").notNull().default(""),
  subject: text("subject").notNull().default(""),
  html: text("html").notNull().default(""),
  options: jsonb("options").$type<DraftOptions>().notNull(),
  status: text("status").$type<"draft" | "scheduled" | "sending">().notNull().default("draft"),
  sendAt: ts("send_at"),
  /** picked by the user, not just the seconds in which Send can be undone */
  planned: boolean("planned").notNull().default(false),
  error: text("error"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("mail_drafts_owner_idx").on(t.ownerId, t.updatedAt), index("mail_drafts_due_idx").on(t.status, t.sendAt)]);

/** A file of a draft or of a sent email. The content of a sent file is dropped after 30 days; the mailbox's Sent folder keeps it. */
export const mailFiles = pgTable("mail_files", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  draftId: uuid("draft_id").references(() => mailDrafts.id, { onDelete: "cascade" }),
  messageId: uuid("message_id").references(() => messages.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  /** bytes received so far: large files arrive in parts */
  received: integer("received").notNull().default(0),
  /** a picture inside the message */
  inline: boolean("inline").notNull().default(false),
  data: bytea("data"),
  createdAt: createdAt(),
}, (t) => [index("mail_files_draft_idx").on(t.draftId), index("mail_files_message_idx").on(t.messageId)]);

// ---------- All mail of a connected Google mailbox ----------
// Only when the mailbox's owner switched it on. Kept: who, when, subject and Gmail's own one-line preview. The text and the
// files are read from Google when an email is opened. Only the owner sees it, admins do not (src/lib/webmail/box.ts).

export type FeedState = {
  /** Gmail's position for what is new */
  history?: string;
  /** older mail: the next page of the list, and ids that were listed but not read yet */
  page?: string; ids?: string[]; oldest?: number; end?: boolean;
  /** Gmail lost our position: emails that are already here are read again */
  again?: boolean;
  /** Outlook and IMAP: how far each folder is read */
  folders?: Record<string, FeedFolder>;
  /** when the folders and labels were last looked up (ms) */
  foldersAt?: number;
};
export type FeedFolder = {
  name: string; /** what its emails are: INBOX, SENT, DRAFT, SPAM, TRASH, "" for the archive, or box:... */ label: string; count: number;
  /** Outlook: the next page, and where changes start */
  next?: string; delta?: string;
  /** IMAP: uidValidity, the newest and oldest uid that were read, and the server's change counter */
  v?: string; high?: number; low?: number; mod?: string;
};
export const mailFeeds = pgTable("mail_feeds", {
  mailboxId: uuid("mailbox_id").primaryKey().references(() => mailboxes.id, { onDelete: "cascade" }),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  state: jsonb("state").$type<FeedState>().notNull().default({}),
  /** all older mail is in */
  complete: boolean("complete").notNull().default(false),
  /** emails in the mailbox when it was switched on */
  total: integer("total").notNull().default(0),
  loaded: integer("loaded").notNull().default(0),
  /** PitchGix may change this mailbox: what is done here is done there too */
  write: boolean("write").notNull().default(false),
  checkedAt: ts("checked_at"),
  /** one reader at a time: the engine or the open inbox */
  busyUntil: ts("busy_until"),
  error: text("error"),
  createdAt: createdAt(),
}, (t) => [index("mail_feeds_owner_idx").on(t.ownerId), index("mail_feeds_checked_idx").on(t.checkedAt)]);

/** One Gmail conversation, summed up from its emails so a list of 100,000 opens at once. */
export const boxThreads = pgTable("box_threads", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mailboxId: uuid("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
  key: text("key").notNull(), // Gmail's thread id
  /** set when it belongs to a conversation with a contact, which shows it instead */
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  who: text("who").notNull().default(""),
  email: text("email").notNull().default(""),
  subject: text("subject").notNull().default(""),
  snippet: text("snippet").notNull().default(""),
  category: text("category").$type<"primary" | "promotions" | "social" | "updates">().notNull().default("primary"),
  n: integer("n").notNull().default(0),
  unread: integer("unread").notNull().default(0),
  lastAt: ts("last_at").notNull().defaultNow(),
  sentAt: ts("sent_at"),
  /** they wrote at least once */
  got: boolean("got").notNull().default(false),
  answered: boolean("answered").notNull().default(false),
  inbox: boolean("inbox").notNull().default(false),
  starred: boolean("starred").notNull().default(false),
  important: boolean("important").notNull().default(false),
  spam: boolean("spam").notNull().default(false),
  trash: boolean("trash").notNull().default(false),
  files: boolean("files").notNull().default(false),
  snoozedUntil: ts("snoozed_until"),
}, (t) => [
  uniqueIndex("box_threads_key_uq").on(t.mailboxId, t.key),
  index("box_threads_owner_idx").on(t.ownerId, t.lastAt),
  index("box_threads_inbox_idx").on(t.ownerId, t.category, t.lastAt).where(sql`inbox`),
  index("box_threads_unread_idx").on(t.ownerId, t.category).where(sql`unread > 0`),
  index("box_threads_contact_idx").on(t.contactId),
  index("box_threads_snoozed_idx").on(t.snoozedUntil),
]);

export const boxMails = pgTable("box_mails", {
  id: id(),
  threadId: uuid("thread_id").notNull().references(() => boxThreads.id, { onDelete: "cascade" }),
  mailboxId: uuid("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull(),
  messageIdHeader: text("message_id_header"),
  /** written by the mailbox's owner */
  out: boolean("out").notNull().default(false),
  fromName: text("from_name").notNull().default(""),
  fromEmail: text("from_email").notNull().default(""),
  to: text("to_line").notNull().default(""),
  subject: text("subject").notNull().default(""),
  snippet: text("snippet").notNull().default(""),
  at: ts("at").notNull(),
  /** in Gmail's words, also for other mailboxes: INBOX, UNREAD, STARRED, IMPORTANT, SENT, DRAFT, SPAM, TRASH, CATEGORY_..., Label_...; tag:... = an Outlook category, box:... = a folder of the user's own */
  labels: text("labels").array().notNull().default(sql`'{}'::text[]`),
  files: boolean("files").notNull().default(false),
}, (t) => [uniqueIndex("box_mails_provider_uq").on(t.mailboxId, t.providerId), index("box_mails_thread_idx").on(t.threadId, t.at),
  index("box_mails_header_idx").on(t.mailboxId, t.messageIdHeader), index("box_mails_draft_idx").on(t.mailboxId, t.at).where(sql`'DRAFT' = ANY(labels)`)]);

/** The text of an email, kept from the first time it is opened. Its files stay in the mailbox. */
export const boxTexts = pgTable("box_texts", {
  mailId: uuid("mail_id").primaryKey().references(() => boxMails.id, { onDelete: "cascade" }),
  html: text("html").notNull().default(""),
  to: text("to_line").notNull().default(""),
  cc: text("cc_line").notNull().default(""),
  files: jsonb("files").$type<{ n: number; name: string; size: string }[]>().notNull().default([]),
  createdAt: createdAt(),
});

/** What the user did here and the mailbox itself still has to be told. */
export const mailChanges = pgTable("mail_changes", {
  id: serial("id").primaryKey(),
  mailboxId: uuid("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
  mailId: uuid("mail_id").notNull().references(() => boxMails.id, { onDelete: "cascade" }),
  add: text("add").array().notNull(),
  drop: text("drop").array().notNull(),
  tries: integer("tries").notNull().default(0),
  busyUntil: ts("busy_until"),
}, (t) => [index("mail_changes_mailbox_idx").on(t.mailboxId, t.id), index("mail_changes_mail_idx").on(t.mailId)]);

/** A label of the mailbox itself (Gmail label, Outlook category, folder) and the label it is here. No label: deleted here, not to be made again. */
export const mailLabelLinks = pgTable("mail_label_links", {
  mailboxId: uuid("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
  remote: text("remote").notNull(),
  name: text("name").notNull(),
  labelId: uuid("label_id").references(() => mailLabels.id, { onDelete: "set null" }),
}, (t) => [primaryKey({ columns: [t.mailboxId, t.remote] }), index("mail_label_links_label_idx").on(t.labelId)]);

export const boxThreadLabels = pgTable("box_thread_labels", {
  threadId: uuid("thread_id").notNull().references(() => boxThreads.id, { onDelete: "cascade" }),
  labelId: uuid("label_id").notNull().references(() => mailLabels.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.threadId, t.labelId] }), index("box_thread_labels_label_idx").on(t.labelId)]);

/** Spam test: a copy of an email sent to the user's own other mailboxes, and the folder each one put it in. */
export type SpamPlace = "waiting" | "inbox" | "promotions" | "social" | "updates" | "spam" | "missing";
export const spamTests = pgTable("spam_tests", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mailboxId: uuid("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
  subject: text("subject").notNull().default(""),
  /** `id`: the Message-ID that is looked for in that mailbox */
  results: jsonb("results").$type<{ mailboxId: string; email: string; id: string; place: SpamPlace }[]>().notNull().default([]),
  createdAt: createdAt(),
}, (t) => [index("spam_tests_owner_idx").on(t.ownerId, t.createdAt)]);

// ---------- Support tickets ----------
// A user sees their own tickets, an admin everyone's (src/lib/support/store.ts). See docs/support-tickets.md.

export const supportTickets = pgTable("support_tickets", {
  /** the ticket's number */
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** who opened it, as their account said at that moment; the screens show the account's name and email of today */
  userName: text("user_name").notNull(),
  userEmail: text("user_email").notNull(),
  subject: text("subject").notNull(),
  /** a small document, never HTML */
  body: jsonb("body").$type<RichDoc>().notNull(),
  status: text("status").$type<TicketStatus>().notNull().default("open"),
  priority: text("priority").$type<Priority>().notNull().default("medium"),
  issue: text("issue").$type<IssueType>().notNull(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  index("support_tickets_user_idx").on(t.userId, t.createdAt),
  index("support_tickets_created_idx").on(t.createdAt),
  check("support_tickets_status_ck", sql`${t.status} in ('open', 'in_progress', 'resolved', 'closed')`),
  check("support_tickets_priority_ck", sql`${t.priority} in ('low', 'medium', 'high', 'urgent')`),
  check("support_tickets_issue_ck", sql`${t.issue} in ('campaigns', 'delivery', 'mailboxes', 'contacts', 'inbox', 'gmb', 'links', 'reports', 'account', 'feature', 'other')`),
]);

/** A file of a ticket. Uploaded just before its ticket is made; one that never gets a ticket is removed after a day. */
export const supportFiles = pgTable("support_files", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ticketId: integer("ticket_id").references(() => supportTickets.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  /** bytes received so far: large files arrive in parts */
  received: integer("received").notNull(),
  data: bytea("data").notNull(),
  createdAt: createdAt(),
}, (t) => [index("support_files_ticket_idx").on(t.ticketId)]);

// ---------- Assistant ----------
// One row per message to the assistant with what came of it, seen only by its own user (src/lib/assistant/store.ts). See docs/rank-assistant-study.md.

export const assistantRuns = pgTable("assistant_runs", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** the conversation: the id of its first message */
  chatId: uuid("chat_id").notNull(),
  /** the request in the user's words */
  text: text("text").notNull(),
  status: text("status").$type<AssistantRunState>().notNull(),
  /** the steps with their costs, and once it runs how far each one is */
  plan: jsonb("plan").$type<AssistantPlan>().notNull(),
  /** a step is being worked on until then: nobody else starts one */
  busyUntil: ts("busy_until"),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
}, (t) => [
  index("assistant_runs_owner_idx").on(t.ownerId, t.createdAt),
  index("assistant_runs_chat_idx").on(t.chatId, t.createdAt),
  check("assistant_runs_status_ck", sql`${t.status} in ('planned', 'answered', 'running', 'done', 'partly', 'failed', 'stopped', 'replaced')`),
]);
