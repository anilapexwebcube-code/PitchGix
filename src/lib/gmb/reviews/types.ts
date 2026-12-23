// Reviews inbox: what is saved about a review, the autopilot's settings and the list filters.
// Safe in client components (no server code).

export type ReviewSource = "google" | "extension";

/** An older version of a review, kept when the reviewer changed it. Newest first in a review's history. */
export type ReviewVersion = { stars: number; comment: string; at: string | null };

/** "" = no reply. "marked" = posted on Google by hand, as the user told us; Google has not confirmed it yet. */
export type ReplyState = "" | "live" | "pending" | "rejected" | "marked";

export type ReplyTone = "friendly" | "professional" | "formal" | "custom";
export const REPLY_TONES: { key: ReplyTone; label: string; hint: string }[] = [
  { key: "friendly", label: "Friendly", hint: "Warm and relaxed, like a local owner." },
  { key: "professional", label: "Professional", hint: "Polite, calm and to the point." },
  { key: "formal", label: "Formal", hint: "No casual words or contractions." },
  { key: "custom", label: "In my own words", hint: "Describe how you talk to customers." },
];

export type AutoReply = {
  enabled: boolean;
  /** a reply goes out on its own from this many stars; 1 = every review */
  floor: number;
  tone: ReplyTone;
  /** used when tone is "custom" */
  toneNote: string;
  language: "auto" | "en";
  /** replies under the floor wait for a person; off = they are posted too */
  approveBelow: boolean;
  /** email the owner each waiting reply, with buttons */
  emailApproval: boolean;
  emailMode: "each" | "daily";
};
export const AUTO_DEFAULTS: AutoReply = {
  enabled: false, floor: 4, tone: "friendly", toneNote: "", language: "auto", approveBelow: true, emailApproval: false, emailMode: "each",
};
export const autoOf = (saved: Partial<AutoReply> | null | undefined): AutoReply => ({ ...AUTO_DEFAULTS, ...(saved ?? {}) });

export type DraftStatus = "writing" | "waiting" | "posting" | "posted" | "discarded" | "answered";
export type PostStatus = "writing" | "draft" | "scheduled" | "posting" | "posted" | "due" | "failed";

/** What a post's picture shows. The picture is drawn from this, so it stays the same if the review changes. */
export type PostImage = { stars: number; quote: string; name: string; business: string };

export const SHOW = [
  { key: "all", label: "All" },
  { key: "needs", label: "Needs reply" },
  { key: "five", label: "5 stars" },
  { key: "low", label: "1 to 3 stars" },
  { key: "edited", label: "Edited" },
  { key: "deleted", label: "Deleted" },
] as const;
export type Show = (typeof SHOW)[number]["key"];
export const showOf = (v: unknown): Show => SHOW.find((s) => s.key === v)?.key ?? "all";

export const PAGE_SIZE = 25;
/** How many reviews can be answered in one go. */
export const BULK_MAX = 20;
/** How many reviews the browser extension reads at a time. */
export const EXTENSION_READS = 30;

/** One review as the pages show it. */
export type ReviewItem = {
  id: string; clientId: string; reviewer: string; photo: string; stars: number; comment: string;
  at: string | null; exact: boolean;
  reply: { text: string; at: string | null; state: ReplyState; reason: string } | null;
  replyUrl: string; history: ReviewVersion[]; editedAt: string | null; deletedAt: string | null;
  /** already on the post list */
  hasPost: boolean;
};

/** The business a review belongs to, with what can be done for it. */
export type ReviewBusiness = {
  id: string; name: string;
  /** replies can be posted from here: a connected Google profile */
  connected: boolean;
  /** the listing on Google */
  googleUrl: string | null;
  /** the link the extension opens; null when the listing has no Google ID or link */
  readUrl: string | null;
};

export type DraftItem = {
  id: string; reviewId: string; business: ReviewBusiness; reviewer: string; stars: number; comment: string; at: string | null;
  options: string[]; reason: string; error: string;
};
export type TemplateItem = { id: string; name: string; stars: number[]; text: string };
export type PostItem = {
  id: string; text: string; image: PostImage; imageUrl: string; ctaUrl: string; scheduledAt: string; status: PostStatus; error: string; postedAt: string | null;
};
