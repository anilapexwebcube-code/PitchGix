// The Birdeye view's filters: what can be asked, whether a business fits, and the filter in words. Tested, no server code.
import { STATUS, isProblem, type BirdRow, type FilterSpec, type GoogleStatus, type Measure, type Nums, type Op, type Rule, type SavedFilter } from "./types";

export const MAX_RULES = 6, MAX_SAVED = 20, NAME_MAX = 60;

export const MEASURES: { key: Measure; label: string; google?: boolean }[] = [
  { key: "google", label: "Status on Google", google: true },
  { key: "views", label: "Views", google: true }, { key: "calls", label: "Calls", google: true },
  { key: "website", label: "Website clicks", google: true }, { key: "directions", label: "Direction requests", google: true },
  { key: "rating", label: "Rating" }, { key: "unreplied", label: "Reviews without a reply" },
  { key: "mapRank", label: "Average map rank" }, { key: "audit", label: "Audit score" }, { key: "todo", label: "Things to do" },
];
const COUNTS: Measure[] = ["views", "calls", "website", "directions"];

/** What can be asked about each measure. `unit` stands behind the number. */
export function opsOf(m: Measure): { op: Op; label: string; unit: string; start: string }[] {
  if (m === "google") return [{ op: "is", label: "is", unit: "", start: "problem" }];
  if (COUNTS.includes(m)) return [
    { op: "fell", label: "fell by at least", unit: "%", start: "30" }, { op: "rose", label: "rose by at least", unit: "%", start: "30" },
    { op: "below", label: "are below", unit: "", start: m === "views" ? "100" : "5" }, { op: "atLeast", label: "are at least", unit: "", start: m === "views" ? "100" : "10" },
  ];
  if (m === "rating") return [{ op: "below", label: "is below", unit: "stars", start: "4" }, { op: "atLeast", label: "is at least", unit: "stars", start: "4.5" }];
  if (m === "mapRank") return [{ op: "worse", label: "is worse than", unit: "", start: "10" }, { op: "better", label: "is better than", unit: "", start: "3" }];
  if (m === "audit") return [{ op: "below", label: "is below", unit: "", start: "70" }, { op: "atLeast", label: "is at least", unit: "", start: "80" }];
  return [{ op: "atLeast", label: "are at least", unit: "", start: "1" }];
}
const LIMIT: Partial<Record<Measure, number>> = { rating: 5, mapRank: 21, audit: 100 };

export const GOOGLE_VALUES: { key: string; label: string }[] = [
  { key: "problem", label: "any problem" }, ...(Object.keys(STATUS) as GoogleStatus[]).map((k) => ({ key: k, label: STATUS[k].label.toLowerCase() })),
];

/** A rule made of allowed parts, or null. Everything saved or sent by a browser goes through here. */
export function cleanRule(x: unknown): Rule | null {
  const r = x as Partial<Rule> | null;
  if (!r || typeof r !== "object" || !MEASURES.some((m) => m.key === r.measure)) return null;
  const measure = r.measure as Measure, op = opsOf(measure).find((o) => o.op === r.op);
  if (!op) return null;
  const value = String(r.value ?? "").trim();
  if (measure === "google") return GOOGLE_VALUES.some((g) => g.key === value) ? { measure, op: op.op, value } : null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  // nothing falls by more than 100%
  const most = op.op === "fell" ? 100 : op.op === "rose" ? 10_000 : LIMIT[measure] ?? 9_999_999;
  return Number(value) <= most ? { measure, op: op.op, value: String(Number(value)) } : null;
}

export function cleanSpec(x: unknown): FilterSpec | null {
  const s = x as Partial<FilterSpec> | null;
  if (!s || !Array.isArray(s.rules) || !s.rules.length || s.rules.length > MAX_RULES) return null;
  const rules = s.rules.map(cleanRule);
  return rules.every((r): r is Rule => !!r) ? { match: s.match === "any" ? "any" : "all", rules } : null;
}

export function cleanSaved(x: unknown): SavedFilter | null {
  const f = x as Partial<SavedFilter> | null, spec = cleanSpec(x);
  const name = typeof f?.name === "string" ? f.name.replace(/\s+/g, " ").trim() : "";
  return spec && name && name.length <= NAME_MAX && typeof f?.id === "string" && /^[\w-]{1,40}$/.test(f.id) ? { id: f.id, name, ...spec } : null;
}

/** "Fell by": change against the days before in percent; null when there is nothing to compare with. */
export function changePct(now: number, before: number): number | null {
  return before > 0 ? ((now - before) / before) * 100 : null;
}

function fits(b: BirdRow, r: Rule): boolean {
  const v = Number(r.value);
  switch (r.measure) {
    case "google": return r.value === "problem" ? isProblem(b.google?.status) : b.google?.status === r.value;
    case "rating": return b.rating != null && !!b.reviews && (r.op === "below" ? b.rating < v : b.rating >= v);
    case "unreplied": return b.unreplied != null && b.unreplied >= v;
    // not in Google's first 20 counts as place 21
    case "mapRank": { if (!b.map) return false; const rank = b.map.avg ?? 21; return r.op === "worse" ? rank > v : rank < v; }
    case "audit": return b.audit != null && (r.op === "below" ? b.audit.score < v : b.audit.score >= v);
    case "todo": return b.checked && b.todo.length >= v;
    default: {
      if (!b.now) return false;
      const now = b.now[r.measure as keyof Nums];
      if (r.op === "below") return now < v;
      if (r.op === "atLeast") return now >= v;
      const pct = b.before ? changePct(now, b.before[r.measure as keyof Nums]) : null;
      return pct != null && (r.op === "fell" ? pct <= -v : pct >= v);
    }
  }
}

export const matches = (b: BirdRow, f: FilterSpec): boolean => (f.match === "any" ? f.rules.some((r) => fits(b, r)) : f.rules.every((r) => fits(b, r)));

/** "views fell by at least 30%" */
export function ruleText(r: Rule): string {
  const m = MEASURES.find((x) => x.key === r.measure)!, o = opsOf(r.measure).find((x) => x.op === r.op)!;
  const value = r.measure === "google" ? GOOGLE_VALUES.find((g) => g.key === r.value)?.label ?? r.value : `${r.value}${o.unit === "%" ? "%" : o.unit ? ` ${o.unit}` : ""}`;
  const label = m.label.charAt(0).toLowerCase() + m.label.slice(1);
  return `${label} ${o.label} ${value}`;
}
export const specText = (f: FilterSpec): string => f.rules.map(ruleText).join(f.match === "any" ? " or " : " and ");
export const sameSpec = (a: FilterSpec, b: FilterSpec) => a.match === b.match && JSON.stringify(a.rules) === JSON.stringify(b.rules);

/** Ready to use. `google`: only of use once a profile is connected. */
export const READY: (SavedFilter & { google?: boolean })[] = [
  { id: "ready-google", name: "Problems on Google", google: true, match: "all", rules: [{ measure: "google", op: "is", value: "problem" }] },
  { id: "ready-calls", name: "Calls down 30%", google: true, match: "all", rules: [{ measure: "calls", op: "fell", value: "30" }] },
  { id: "ready-views", name: "Views down 30%", google: true, match: "all", rules: [{ measure: "views", op: "fell", value: "30" }] },
  { id: "ready-reviews", name: "Reviews waiting for a reply", match: "all", rules: [{ measure: "unreplied", op: "atLeast", value: "1" }] },
  { id: "ready-rating", name: "Rating under 4", match: "all", rules: [{ measure: "rating", op: "below", value: "4" }] },
  { id: "ready-todo", name: "Something to do", match: "all", rules: [{ measure: "todo", op: "atLeast", value: "1" }] },
];
