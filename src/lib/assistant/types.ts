// Shapes of the assistant, shared by the server code, the database and the panel. See docs/rank-assistant-study.md.
import type { Frequency, GridBusiness, Unit } from "../gmb/grid/types";
import type { ToolKey } from "../tools";

/** One kind of work. A plan has each kind at most once. */
export type StepKind = "scan" | "schedule" | "deep" | "crawl" | "replies" | "posts" | "links" | "reply" | "reviewlink" | "suspension" | "tags" | "email";
export const STEP_KINDS: StepKind[] = ["scan", "schedule", "deep", "crawl", "suspension", "reviewlink", "replies", "reply", "posts", "tags", "email", "links"];
/**
 * `tool`: what the user's team must have. `once`: it costs credits or creates something, so it is never repeated by itself.
 * `business`: whether it is about one: "must" have it, "may" use it, or "no". It never has to be saved first: one that is not in the user's list is looked up on Google.
 */
export const KINDS: Record<StepKind, { tool: ToolKey; once: boolean; business: "must" | "may" | "no" }> = {
  scan: { tool: "gmb_grid_scan", once: true, business: "must" },
  schedule: { tool: "gmb_grid_scan", once: true, business: "must" },
  deep: { tool: "gmb_deep_audit", once: true, business: "must" },
  crawl: { tool: "gmb_site_audit", once: false, business: "may" },
  replies: { tool: "gmb_reviews", once: false, business: "may" },
  posts: { tool: "gmb_posts", once: false, business: "must" },
  links: { tool: "link_building", once: true, business: "may" },
  reply: { tool: "gmb_review_reply", once: false, business: "may" },
  reviewlink: { tool: "gmb_review_link", once: false, business: "must" },
  suspension: { tool: "gmb_suspension_check", once: false, business: "must" },
  tags: { tool: "gmb_meta_tags", once: false, business: "no" },
  email: { tool: "outreach", once: false, business: "no" },
};
/** Free, quick and nothing is made or saved by them: a plan with only these needs no Start. */
export const AT_ONCE: StepKind[] = ["reply", "email", "tags", "reviewlink", "suspension"];
/** The assistant shows for anyone with one of these. */
export const ASSISTANT_TOOLS = [...new Set(STEP_KINDS.map((k) => KINDS[k].tool))];
export const hasAssistant = (tools: readonly ToolKey[]) => ASSISTANT_TOOLS.some((k) => tools.includes(k));

export const TOPICS = ["calls", "views", "clicks", "directions", "rank", "reviews", "audit", "website", "credits", "emails", "links", "next"] as const;
/** A question about the user's own numbers. */
export type Topic = (typeof TOPICS)[number];

/** What was asked for, before it is a plan. `null` or "": not said. */
export type Ask = {
  kind: StepKind;
  /** search terms of a scan, what the posts are about, or the keyword of meta tags */
  words: string[];
  /** points on each side of the grid */
  size: number | null;
  spacing: number | null; unit: Unit | null;
  weeks: number | null; months: number | null;
  /** how many posts */
  count: number | null;
  every: Frequency | null; /** 1 = Monday … 7 = Sunday */ weekday: number | null;
  /** the page to read or the website to crawl */
  url: string;
  /** the review to answer, or what the email is about */
  text: string; stars: number | null;
  /** a text written before, and how it should change */
  draft: string; how: string;
};
export type Intent = {
  /** as written, or a Google Maps link; "" when none was named */
  business: string;
  /** its city or area, when that was said */
  near: string;
  asks: Ask[]; questions: Topic[];
  /** addresses of PitchGix pages that do what was asked */
  pages: string[];
  /** asked for, but not something the assistant does */
  cannot: string[];
  /** what the assistant says to it in its own words; "{name}" stands for the person's first name */
  say: string;
  /** the help guides it was answered from */
  guides?: string[];
  /** what the person could say next */
  next?: string[];
  /** in messages saved before there could be more than one guide */
  guide?: string;
};

export type CostUnit = "grid" | "audit";
export type Cost = { unit: CostUnit; n: number };
export type StepState = "waiting" | "working" | "done" | "failed" | "skipped";
export type Step = {
  kind: StepKind; title: string; detail: string; cost: Cost[];
  /** what it will cost later, in words */
  later: string;
  /** why it cannot run; "" when it can */
  locked: string;
  /** switched off by the user */
  off: boolean;
  ask: Ask;
  state: StepState; done: number; total: number;
  result: string; error: string;
  /** what it wrote, to read and copy; missing in requests made before this existed */
  text?: string;
  /** how often OpenAI was too busy for it; it is tried again by itself */
  tries?: number;
  /** the map scan, crawl or deep audit that was started for it, how many pieces of it were done, and the seconds Google wants to be left alone */
  job?: string; turns?: number; pause?: number;
  /** where its result is, or where to do it by hand */
  href: string;
};

/** A business on Google that is not in the user's list. */
export type Place = GridBusiness & { city: string; phone: string };
/** `id`: a saved business; "" for one found on Google, which is then in `place`. */
export type Choice = { id: string; name: string; hint: string; place?: Place };
/** Something the plan still needs to know. `optional`: it can start without. */
export type Need = { field: "business"; text: string; choices: Choice[]; optional?: boolean } | { field: "words" | "url" | "review"; text: string; optional?: boolean };
export type Answer = { text: string; href: string; link: string; /** more places to read on or to do it */ more?: { href: string; link: string }[] };
export type Plan = {
  intent: Intent;
  business: Choice | null;
  answers: Answer[]; notes: string[]; needs: Need[]; steps: Step[];
  /** credits left when the plan was made; null = no limit */
  left: Record<CostUnit, number | null>;
  /** when its costs were worked out; missing in the first plans */
  madeAt?: string;
};

/** `replaced`: a later message in the conversation changed this plan. */
export type RunState = "planned" | "answered" | "running" | "done" | "partly" | "failed" | "stopped" | "replaced";
/** One message of the user with what came of it. */
export type Run = { id: string; chatId: string; text: string; status: RunState; plan: Plan; at: string; /** another request is working on it right now */ busy: boolean };

export type Suggestion = { text: string; href: string; /** a request the assistant can do for it */ ask?: string; business?: string };
/** A conversation in the list. */
export type Chat = { id: string; title: string; at: string; turns: number; business: string; status: RunState };
export type Opening = { /** the person's first name, or "" */ name: string; suggestions: Suggestion[]; /** the kinds of work this user can use */ kinds: StepKind[] };

export const TEXT_MAX = 6000;
/** The costs of a plan older than this are worked out again when its conversation is opened. */
export const PLAN_MINUTES = 15;
export const REPLIES_MAX = 30;
