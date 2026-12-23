// Shapes of the Posts calendar, shared by the server code and the pages.
import type { PostStatus } from "../reviews/types";

export type PostSource = "manual" | "plan" | "review";

/** The button under a post. Google opens the profile's own number for "call", so that one has no link. */
export type Cta = "none" | "learn_more" | "book" | "order" | "shop" | "sign_up" | "call";
export const CTAS: { key: Cta; label: string; google: string }[] = [
  { key: "none", label: "No button", google: "" },
  { key: "learn_more", label: "Learn more", google: "LEARN_MORE" },
  { key: "book", label: "Book", google: "BOOK" },
  { key: "order", label: "Order online", google: "ORDER" },
  { key: "shop", label: "Buy", google: "SHOP" },
  { key: "sign_up", label: "Sign up", google: "SIGN_UP" },
  { key: "call", label: "Call now", google: "CALL" },
];
export const isCta = (v: unknown): v is Cta => CTAS.some((c) => c.key === v);
export const needsLink = (c: Cta) => c !== "none" && c !== "call";

/** What makes a post an event or an offer. Days and times are the clock where the business is. A post without it is an update. */
export type Happening = { kind: "event" | "offer"; title: string; from: string; fromTime: string; to: string; toTime: string; coupon: string; terms: string; link: string };
export const TITLE_CHARS = 58, COUPON_CHARS = 58, TERMS_CHARS = 1000;

export type PhotoSource = "upload" | "ai" | "google";
export type PhotoItem = { id: string; path: string; source: PhotoSource; library: boolean };

export type CalPost = {
  id: string; text: string; topic: string; source: PostSource; status: PostStatus;
  scheduledAt: string | null; postedAt: string | null; cta: Cta; ctaUrl: string;
  /** `photo` is empty for the picture drawn from a review */
  picture: { path: string; kind: PhotoSource | "review"; photo: string } | null;
  error: string; approvedAt: string | null; returnedAt: string | null; returnReason: string; googleName: string; happening: Happening | null;
};

/** What the editor sends. `picture`: a photo's id, "review" to keep the review picture, or "" for none. */
export type PostInput = { id: string | null; text: string; topic: string; cta: Cta; ctaUrl: string; picture: string; day: string; time: string; happening: Happening | null };
export type SaveMode = "draft" | "schedule" | "now";

// ---------- auto posting ----------

export type Topic = { text: string; share: number; url: string };
export type ImageMode = "none" | "ai" | "own";
export type Plan = {
  enabled: boolean; timezone: string;
  /** 1 = Monday ... 7 = Sunday */
  days: number[];
  /** only the first chosen weekday of each month */
  monthly: boolean;
  hour: number; topics: Topic[]; imageMode: ImageMode; cta: "none" | "learn_more" | "call";
  /** a person approves each post before it goes out */
  approve: boolean;
};
export const PRESETS: { key: string; label: string; note: string; days: number[]; monthly: boolean }[] = [
  { key: "daily", label: "Every day", note: "About 30 a month", days: [1, 2, 3, 4, 5, 6, 7], monthly: false },
  { key: "three", label: "3 times a week", note: "About 12 a month", days: [1, 3, 5], monthly: false },
  { key: "two", label: "Twice a week", note: "About 8 a month", days: [2, 5], monthly: false },
  { key: "one", label: "Once a week", note: "About 4 a month", days: [2], monthly: false },
  { key: "month", label: "Once a month", note: "12 a year", days: [2], monthly: true },
];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const TOPICS_MAX = 100, TOPIC_CHARS = 120, PLAN_WEEKS = 4;
/** AI pictures one user can make in a calendar month. */
export const AI_PICTURES = 30;
export const LIBRARY_MAX = 60;

/** One day of the plan: written already, still open, or taken out by the user. */
export type QueueDay = { day: string; state: "written" | "open" | "out"; topic: string; postId: string | null };

// ---------- client approval ----------

export const APPROVAL_DAYS = 45, REASON_CHARS = 300;
export type ApprovalItem = {
  id: string; month: string; url: string; email: string; note: string; openedAt: string | null; expiresAt: string; emailedAt: string | null;
  total: number; approved: number; returned: number;
};
export type ApprovalPost = { id: string; text: string; at: string; cta: Cta; ctaUrl: string; picture: string; state: "waiting" | "approved" | "returned"; reason: string; locked: boolean; happening: Happening | null };

// ---------- posts on Google ----------

export type GooglePost = {
  name: string; type: "Update" | "Event" | "Offer" | "Alert"; state: "live" | "scheduled" | "checking" | "rejected" | "other"; text: string; title: string; photo: string;
  button: string; buttonUrl: string; coupon: string; terms: string; at: string; url: string;
  /** the days of an event or an offer, in words */
  when: string;
};
