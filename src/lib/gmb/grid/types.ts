// Shapes of the map rank grid scan. Safe to import from client components.

export type LatLng = { lat: number; lng: number };
export type GridShape = "square" | "round" | "draw";
export type Unit = "mi" | "km";

/** The business whose rank is measured. */
export type GridBusiness = {
  name: string; placeId: string; cid: string; address: string; category: string; website: string; mapsUrl: string;
  rating: number | null; reviews: number | null; lat: number | null; lng: number | null;
  /** two-letter country of the listing: Google orders results differently per country */
  country: string;
  /** profile picture on Google; "" = none, missing = never looked up */
  photo?: string;
};

/** Everything needed to run the same grid again. */
export type GridConfig = {
  business: GridBusiness;
  /** centre of the grid */
  lat: number; lng: number;
  unit: Unit; shape: GridShape;
  /** points per side (3–13); for a drawn area the number is not used */
  size: number;
  spacingM: number;
  polygon: LatLng[];
  /** the points that are searched, after edits and skips */
  points: LatLng[];
  /** points left out because they are on water or in a large park: shown hollow, never searched */
  skipped: LatLng[];
  keywords: string[];
};

/** A business Google showed at one or more points. */
export type ScanBiz = {
  name: string; placeId: string; cid: string; address: string; category: string;
  rating: number | null; reviews: number | null; lat: number | null; lng: number | null; photo?: string;
};

/** What was found at one point: indexes into KeywordData.biz, in Google's order (up to 20). */
export type ScanPoint = { s: 0 | 1 | 2; list: number[]; rank: number | null; tries?: number };
export const TODO = 0, OK = 1, FAILED = 2;

/** One keyword of a scan; points are in the same order as the scan's points. */
export type KeywordData = { biz: ScanBiz[]; points: ScanPoint[] };

export type Priority = "high" | "medium" | "low";
export type AiSummary = { summary: string; recommendations: { title: string; priority: Priority; text: string; expected: string }[] };

export type Frequency = "daily" | "weekly" | "biweekly" | "monthly";
export type ScheduleRule = {
  frequency: Frequency;
  /** 1 = Monday … 7 = Sunday (weekly and every 2 weeks) */
  weekday: number;
  /** 1–28 (monthly) */
  monthday: number;
  /** "HH:MM" in the timezone */
  time: string;
  timezone: string;
};

export const MAX_KEYWORDS = 5;
export const MAX_POINTS = 225;
export const SIZES = [3, 5, 7, 9, 11, 13];
export const SPACINGS: Record<Unit, number[]> = { mi: [0.25, 0.5, 1, 1.5, 2, 3, 5], km: [0.25, 0.5, 1, 1.5, 2, 3, 5, 8] };
