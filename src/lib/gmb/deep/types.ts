// Shapes of the deep audit. Safe to import from client components.

export type DeepGoal = "visibility" | "calls" | "beat" | "basics";
export const GOALS: { key: DeepGoal; label: string; hint: string }[] = [
  { key: "visibility", label: "Show up in more areas", hint: "The plan leads with the map: the keywords and blocks where a push moves you into the top 3." },
  { key: "calls", label: "Get more calls", hint: "The plan leads with what a searcher sees: reviews, rating, photos, hours and the website." },
  { key: "beat", label: "Beat one competitor", hint: "The plan leads with the head-to-head against the rival you marked to beat." },
  { key: "basics", label: "Fix the basics first", hint: "The plan leads with the profile and website checks that fail today." },
];

/** What was read from a rival's website (the same reader as the audit, one page). */
export type RivalSite = {
  https: boolean; title: string; h1: string; words: number;
  localBusinessSchema: boolean;
  /** tracked keywords found in the title or main heading */
  keywordsInTitle: number;
};

/** A competitor picked for the head-to-head. Details are read after launch; null until then, or when it failed. */
export type DeepRival = {
  name: string; placeId: string; cid: string; address: string; category: string;
  rating: number | null; reviews: number | null; photo?: string;
  /** the one to beat */
  target: boolean;
  details: {
    categories: string[]; hoursSet: boolean; hoursPerWeek: number | null; description: number;
    attributes: number; website: string; phone: string; claimable: boolean | null;
  } | null;
  site: RivalSite | null;
  /** why the details or the website could not be read */
  error?: string;
  /** set once the read was tried, so it is not tried again on every visit */
  read?: boolean;
};

export const MAX_KEYWORDS = 5;
export const MAX_RIVALS = 8;
export const SIZES = [3, 5, 7, 9] as const;
/** spacing between points, in the chosen unit */
export const SPACINGS: { key: string; label: string; mi: number; km: number }[] = [
  { key: "dense", label: "Dense", mi: 0.5, km: 0.8 },
  { key: "city", label: "City", mi: 1, km: 1.6 },
  { key: "metro", label: "Metro", mi: 1.5, km: 2.4 },
  { key: "wide", label: "Wide", mi: 2.5, km: 4 },
];
