// Turns the strategy of a Link Building campaign into one planned link after another: day, page and anchor text.
import { ANCHORS, MONTH_DAYS, cityOpen, blogLinks, liveLines, splitAnchors, type AnchorKind, type ModuleKind, type Strategy, type Target, type Terms } from "@/app/(app)/campaigns/new/strategy-data";
import type { BusinessSetup } from "@/app/(app)/campaigns/new/wizard-data";

export type PlannedLink = {
  /** id of the module line in the strategy */
  line: string; month: number; kind: ModuleKind; dueOn: string; targetUrl: string; anchorType: AnchorKind | null; anchorText: string | null;
};

/** "2026-12-30" + 3 = "2027-01-02" */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Hands out a target's anchors: every type in its share, mixed over time, and its keywords in turn. */
function anchorsOf(t: Target, links: number) {
  const split = splitAnchors(t, links), given: Record<AnchorKind, number> = { primary: 0, generic: 0, branded: 0, partial: 0 };
  let n = 0;
  return (): { anchorType: AnchorKind | null; anchorText: string | null } => {
    if (!split) return { anchorType: null, anchorText: null };
    n++;
    const behind = (k: AnchorKind) => (given[k] < split[k] ? (split[k] * n) / links - given[k] : -Infinity);
    const type = ANCHORS.map((a) => a.key).reduce((best, k) => (behind(k) > behind(best) ? k : best));
    const words = t.keywords[type];
    return { anchorType: type, anchorText: words[given[type]++ % words.length] };
  };
}

/** Every link of the campaign. Locked City Blog modules have none. `start` is the first day of month 1; a month is 30 days. */
export function planLinks(s: Strategy, b: BusinessSetup, terms: Terms, start: string): PlannedLink[] {
  const open = cityOpen(terms, b.city), website = b.website.trim();
  const pages = new Map(s.pages.map((p) => [p.id, { url: p.target.url ?? website, next: anchorsOf(p.target, blogLinks(s.months, p.id, open)) }]));
  return s.months.flatMap((m, i) => {
    const main = { url: m.target.url ?? website, next: anchorsOf(m.target, blogLinks([m], "main", open)) };
    return liveLines(m, open).flatMap((l) => Array.from({ length: l.quantity }, (_, j): PlannedLink => {
      const dueOn = addDays(start, i * MONTH_DAYS + l.delay + Math.floor((j * Math.max(1, m.drip)) / l.quantity));
      const link = { line: l.id, month: i + 1, kind: l.kind, dueOn };
      if (l.kind === "citation") return { ...link, targetUrl: b.citationMode === "custom" && b.citationUrl.trim() ? b.citationUrl.trim() : website, anchorType: null, anchorText: null };
      const page = pages.get(l.page) ?? main;
      return { ...link, targetUrl: page.url.trim(), ...page.next() };
    }));
  });
}
