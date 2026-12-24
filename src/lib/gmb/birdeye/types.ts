// The Birdeye view: shapes and names shared by the server, the page and the tests. No server code here.

/** What Google says about a connected profile. */
export type GoogleStatus = "ok" | "unverified" | "suspended" | "disabled" | "missing" | "no_access";
export type AlertKind = "suspended" | "status" | "back" | "drop";

export const STATUS: Record<GoogleStatus, { label: string; tip: string; /** 0 fine, 2 look at it, 3 urgent */ rank: 0 | 2 | 3 }> = {
  ok: { label: "Verified", tip: "Verified and in good standing on Google.", rank: 0 },
  unverified: { label: "Not verified", tip: "Changes made to the profile do not reach Google Maps until its verification is finished.", rank: 2 },
  suspended: { label: "Suspended", tip: "Google suspended the profile. Customers cannot find it until Google puts it back.", rank: 3 },
  disabled: { label: "Disabled", tip: "Google switched the profile off because it breaks its guidelines.", rank: 3 },
  missing: { label: "Not found", tip: "Google has no such profile any more: it was deleted, or merged with another one.", rank: 3 },
  no_access: { label: "No access", tip: "The connected Google account can no longer open this profile.", rank: 3 },
};
export const isProblem = (s: GoogleStatus | null | undefined): s is GoogleStatus => !!s && s !== "ok";

export type Nums = { views: number; calls: number; website: number; directions: number };
export type Todo = { level: "bad" | "warn"; text: string; href: string };

export type BirdRow = {
  id: string; name: string; sub: string; photo: string; owner: string | null; ownerName: string | null;
  /** null: no Google profile is connected to this business */
  google: { status: GoogleStatus | null; since: string | null; checkedAt: string | null } | null;
  /** Google's numbers in the window; null: not read yet, or not connected */
  now: Nums | null; before: Nums | null;
  rating: number | null; reviews: number | null;
  /** null: its reviews are not read in the Reviews inbox */
  unreplied: number | null;
  map: { scanId: string; avg: number | null; keyword: string; more: number; at: string } | null;
  audit: { score: number; at: string } | null;
  /** false: nothing about this business was looked at, so "all good" would be a guess */
  checked: boolean;
  todo: Todo[];
};

export const WINDOWS = [7, 30, 60, 90] as const;
export type Days = (typeof WINDOWS)[number];
export const daysOf = (v: unknown): Days => WINDOWS.find((d) => String(d) === v) ?? 30;

/** The alert history goes further back: a suspension is worth finding months later. */
export const ALERT_WINDOWS = [30, 90, 180] as const;
export const alertDaysOf = (v: unknown): number => ALERT_WINDOWS.find((d) => String(d) === v) ?? 180;

export type Workspace = { id: string; name: string; ownerId: string; ownerName: string | null; count: number };
export const WORKSPACE_MAX = 60;

// ---------- filters ----------

export type Measure = "google" | "views" | "calls" | "website" | "directions" | "rating" | "unreplied" | "mapRank" | "audit" | "todo";
export type Op = "is" | "fell" | "rose" | "below" | "atLeast" | "worse" | "better";
export type Rule = { measure: Measure; op: Op; /** a number, or for `google` a status or "problem" */ value: string };
export type FilterSpec = { match: "all" | "any"; rules: Rule[] };
export type SavedFilter = FilterSpec & { id: string; name: string };
