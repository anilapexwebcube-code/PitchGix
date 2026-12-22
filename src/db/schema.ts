import {
  pgTable, uuid, text, timestamp, boolean, integer, jsonb, bigserial, primaryKey, index, uniqueIndex, numeric, check, customType, date,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { PageCheck } from "../lib/link-building/page-check";
import type { BusinessSetup } from "../app/(app)/campaigns/new/wizard-data";
import type { AuditResults, AuditSummary, ProfileEntry } from "../lib/gmb/types";
import type { AiSummary, GridConfig, KeywordData, ScheduleRule } from "../lib/gmb/grid/types";
import type { DeepGoal, DeepRival } from "../lib/gmb/deep/types";
import type { GridBusiness } from "../lib/gmb/grid/types";
import type { LeadStage, WidgetMode, WidgetOptions } from "../lib/gmb/widget/types";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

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
}, (t) => [index("audit_created_idx").on(t.createdAt)]);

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
}, (t) => [index("templates_owner_idx").on(t.createdBy)]);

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
};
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
  index("messages_contact_idx").on(t.contactId),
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
  index("inbound_contact_idx").on(t.contactId, t.receivedAt),
  uniqueIndex("inbound_provider_uq").on(t.mailboxId, t.providerId),
  index("inbound_received_idx").on(t.receivedAt),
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
  index("deals_owner_idx").on(t.ownerId),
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
}, (t) => [index("ai_usage_created_idx").on(t.createdAt)]);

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
}, (t) => [index("desk_queries_user_idx").on(t.userId, t.createdAt)]);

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
}, (t) => [index("gmb_clients_name_idx").on(sql`lower(${t.name})`), index("gmb_clients_owner_idx").on(t.createdBy)]);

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

/** Grid credits used per calendar month (UTC), one per search; kept when scans are deleted. */
export const gridUsage = pgTable("grid_usage", {
  month: text("month").primaryKey(), // "2026-12"
  used: integer("used").notNull().default(0),
});

// ---------- Notifications ----------
export type NotificationKind = "reply" | "mailbox_error" | "gmb_issue" | "grid_scan" | "audit_lead" | "link_campaign";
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

// ---------- Link Building ----------
// Campaigns of the Link Building wizard. Kept apart from `campaigns`, which the email sending engine works through.
/** A user submits a draft; an admin reviews it, approves or rejects it, and starts it. */
export type LinkCampaignStatus = "draft" | "submitted" | "review" | "approved" | "rejected" | "active" | "paused" | "completed";
export type LinkModuleKind = "citation" | "niche" | "city";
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
  /** planned links, and their credits: an estimate for a draft, the amount paid after launch */
  links: integer("links").notNull().default(0),
  credits: integer("credits").notNull().default(0),
  /** the rates the campaign was launched with; later changes in Settings do not touch it */
  rates: jsonb("rates").$type<LinkRates>(),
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
  kind: text("kind").$type<"created" | "saved" | "launched" | "paused" | "resumed" | "posted" | "reopened" | "completed" | "added" | "edited" | "removed" | "submitted" | "review" | "approved" | "rejected" | "lost" | "live" | "proof" | "report">().notNull(),
  text: text("text").notNull(),
  createdAt: createdAt(),
}, (t) => [index("link_history_campaign_idx").on(t.campaignId, t.createdAt)]);

/** Credits added (+) and used (-). The balance is the sum. */
export const linkCredits = pgTable("link_credits", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  amount: integer("amount").notNull(),
  note: text("note").notNull(),
  campaignId: uuid("campaign_id").references(() => linkCampaigns.id, { onDelete: "set null" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("link_credits_campaign_idx").on(t.campaignId)]);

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
