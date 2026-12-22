// Step 2 of the campaign wizard: the shape of a strategy and everything calculated from it.
// The browser and the server both use it. Prices, limits, the balance and the city network come in as `Terms`.
import type { LinkAnchorType, LinkModuleKind, LinkRates } from "@/db/schema";
import { parseUrl, slugify, type BusinessSetup } from "./wizard-data";

export type ModuleKind = LinkModuleKind;
export type AnchorKind = LinkAnchorType;
export type Mix = Record<AnchorKind, number>;

/** What the workspace offers: links per month and credits per link of each module, the cities City Blog reaches, and the credits to spend. */
export type Terms = { modules: LinkRates; cities: string[]; balance: number };
/** `start` is the quantity a new module begins with. */
export const MODULES: Record<ModuleKind, { label: string; start: number }> = {
  citation: { label: "Citations", start: 10 },
  niche: { label: "Niche Blog", start: 5 },
  city: { label: "City Blog", start: 5 },
};
export const KINDS = Object.keys(MODULES) as ModuleKind[];
export const ANCHORS: { key: AnchorKind; label: string; short: string }[] = [
  { key: "primary", label: "Primary", short: "P" }, { key: "generic", label: "Generic", short: "G" },
  { key: "branded", label: "Branded", short: "B" }, { key: "partial", label: "Partial Match", short: "PM" },
];
export const DEFAULT_MIX: Mix = { primary: 50, generic: 10, branded: 10, partial: 30 };
export const RECOMMENDED_MIX: Mix = { primary: 20, generic: 20, branded: 40, partial: 20 };
export const mixText = (m: Mix) => ANCHORS.map((a) => m[a.key]).join(" / ");

export const MAX_MONTHS = 12, MONTH_DAYS = 30;
export const TOP_UPS = [100, 250, 500];

/** Where links go and the words they use. `url` is null while it follows the website of Step 1. */
export type Target = { url: string | null; keywords: Record<AnchorKind, string[]>; mix: Mix; /** typed by hand since the last generation */ custom: boolean; round: number };
export type ModuleLine = { id: string; kind: ModuleKind; quantity: number; /** days after the month starts */ delay: number; /** "main" or the id of a service page */ page: string };
export type Month = { id: string; drip: number; lines: ModuleLine[]; target: Target };
export type ServicePage = { id: string; name: string; target: Target };
export type Strategy = {
  /** null while it follows the business name */
  name: string | null;
  months: Month[]; active: string; pages: ServicePage[];
  /** The answer to the Limited Posting popup, and the city it was given for. */
  cityAnswer: { city: string; requested: boolean } | null;
};

const newId = () => crypto.randomUUID();
const noKeywords = (): Target["keywords"] => ({ primary: [], generic: [], branded: [], partial: [] });
export const newTarget = (url: string | null): Target => ({ url, keywords: noKeywords(), mix: DEFAULT_MIX, custom: false, round: 0 });
// a fixed id: the server and the browser must render the same first month
export const NEW_STRATEGY: Strategy = { name: null, months: [{ id: "first", drip: 0, lines: [], target: newTarget(null) }], active: "first", pages: [], cityAnswer: null };

/** A new last month. It takes the drip window and anchors of `from`, and its modules too when it is a duplicate. */
export function addMonth(s: Strategy, from: Month, withModules: boolean): Strategy {
  if (s.months.length >= MAX_MONTHS) return s;
  const month: Month = { ...from, id: newId(), lines: withModules ? from.lines.map((l) => ({ ...l, id: newId() })) : [] };
  return { ...s, months: [...s.months, month], active: month.id };
}
/** The months after it move up one number, and the one that takes its place opens. */
export function removeMonth(s: Strategy, id: string): Strategy {
  if (s.months.length < 2) return s;
  const at = s.months.findIndex((m) => m.id === id), months = s.months.filter((m) => m.id !== id);
  return { ...s, months, active: s.active === id ? months[Math.min(at, months.length - 1)].id : s.active };
}
export const addPage = (s: Strategy): Strategy => ({ ...s, pages: [...s.pages, { id: newId(), name: "", target: newTarget("") }] });
/** Modules that linked to the page go back to the main page. */
export const removePage = (s: Strategy, id: string): Strategy => ({
  ...s, pages: s.pages.filter((p) => p.id !== id),
  months: s.months.map((m) => ({ ...m, lines: m.lines.map((l) => (l.page === id ? { ...l, page: "main" } : l)) })),
});

export const used = (m: Month, kind: ModuleKind) => m.lines.reduce((n, l) => n + (l.kind === kind ? l.quantity : 0), 0);
export function addLine(m: Month, kind: ModuleKind, limit: number): Month {
  const quantity = Math.min(MODULES[kind].start, limit - used(m, kind));
  return quantity > 0 ? { ...m, lines: [...m.lines, { id: newId(), kind, quantity, delay: 0, page: "main" }] } : m;
}

/** Is the business's city in the posting network? City Blog needs it. */
export const cityOpen = (terms: Terms, city: string) => terms.cities.some((c) => slugify(c) === slugify(city));
/** Lines that count. City Blog lines are kept but not counted while the city is locked. */
export const liveLines = (m: Month, open: boolean) => (open ? m.lines : m.lines.filter((l) => l.kind !== "city"));
/** First and last day a module posts, counted from the start of its month. */
export const postingDays = (l: ModuleLine, drip: number) => ({ first: l.delay + 1, last: l.delay + Math.max(1, drip) });

export const mixTotal = (m: Mix) => ANCHORS.reduce((n, a) => n + m[a.key], 0);
export const hasKeywords = (t: Target) => ANCHORS.some((a) => t.mix[a.key] > 0 && t.keywords[a.key].length > 0);

/** How many of `links` each anchor type gets. The share of a type without keywords goes to the others, in proportion. */
export function splitAnchors(t: Target, links: number): Mix | null {
  const share = (k: AnchorKind) => (t.keywords[k].length ? t.mix[k] : 0);
  const total = ANCHORS.reduce((n, a) => n + share(a.key), 0);
  if (!total) return null;
  const parts = ANCHORS.map(({ key }) => { const exact = (links * share(key)) / total; return { key, n: Math.floor(exact), rest: exact % 1 }; });
  let left = links - parts.reduce((n, p) => n + p.n, 0);
  for (const p of [...parts].sort((a, b) => b.rest - a.rest)) if (left-- > 0) p.n++;
  return Object.fromEntries(parts.map((p) => [p.key, p.n])) as Mix;
}

export type AnchorAdvice = { mix: string; missing: string; repeated: string };
/** Advice that does not stop the wizard; "" when there is nothing to say. */
export function anchorAdvice(t: Target): AnchorAdvice {
  const { primary, partial, branded } = t.mix, commercial = primary + partial, problems: string[] = [];
  if (mixTotal(t.mix) === 100) {
    if (commercial > 40) problems.push(`Primary and Partial Match make up ${commercial}% of the links. Keep them at 40% or less.`);
    if (branded < 30 || branded > 60) problems.push(`Branded is ${branded}%. A natural profile has 30% to 60%.`);
  }
  const missing = ANCHORS.filter((a) => t.mix[a.key] > 0 && !t.keywords[a.key].length).map((a) => a.label);
  const all = ANCHORS.flatMap((a) => t.keywords[a.key].map((k) => k.toLowerCase()));
  const repeated = [...new Set(all.filter((k, i) => all.indexOf(k) !== i))];
  return {
    mix: problems.join(" "),
    missing: missing.length ? `${missing.join(", ")} ${missing.length === 1 ? "has a percentage but no keywords. Its" : "have a percentage but no keywords. Their"} share goes to the other types. Add keywords, or set it to 0%.` : "",
    repeated: repeated.length ? `Used in more than one type: ${repeated.join(", ")}. Keep each keyword in one type.` : "",
  };
}

/** Sample keywords made from the business. Each round gives the next ones from the list. */
export function generateKeywords(b: BusinessSetup, subject: string, round: number): Target["keywords"] {
  const what = (subject || b.niche || b.siteCategory || b.name).toLowerCase(), city = b.city, name = b.name, host = parseUrl(b.website)?.hostname.replace(/^www\./, "");
  const pools: Record<AnchorKind, string[]> = {
    primary: [`${what} ${city}`, `${what} in ${city}`, `best ${what} ${city}`, `${what} near me`, `top ${what} ${city}`, `local ${what}`],
    generic: ["visit website", "learn more", "read more", "see details", "click here", "this page"],
    branded: [name, `${name} ${city}`, host ?? `${name} website`, `${name} reviews`, `about ${name}`, `contact ${name}`],
    partial: [`trusted ${what} services`, `find a ${what} in ${city}`, `affordable ${what} options`, `book a ${what} today`, `${what} for families in ${city}`, `experienced ${what} team`],
  };
  const pick = (all: string[]) => { const list = [...new Set(all.map((x) => x.trim()))]; return [0, 1, 2].map((i) => list[(round * 3 + i) % list.length]); };
  return { primary: pick(pools.primary), generic: pick(pools.generic), branded: pick(pools.branded), partial: pick(pools.partial) };
}

export type PageLinks = { id: string; name: string; url: string } & Record<ModuleKind, number> & { total: number };
export type Summary = { modules: number; links: number; byKind: Record<ModuleKind, number>; pages: PageLinks[]; credits: number; missing: number; lastDay: number };

/** Campaign-wide totals. Citations always count for the main website. */
export function summarise(s: Strategy, b: BusinessSetup, terms: Terms): Summary {
  const open = cityOpen(terms, b.city);
  const pages: PageLinks[] = [{ id: "main", name: "Main website", url: b.website }, ...s.pages.map((p, i) => ({ id: p.id, name: p.name || `Service page ${i + 1}`, url: p.target.url ?? "" }))]
    .map((p) => ({ ...p, citation: 0, niche: 0, city: 0, total: 0 }));
  const byKind = { citation: 0, niche: 0, city: 0 };
  let modules = 0, lastDay = 0;
  s.months.forEach((m, i) => liveLines(m, open).forEach((l) => {
    const page = (l.kind !== "citation" && pages.find((p) => p.id === l.page)) || pages[0];
    modules++;
    byKind[l.kind] += l.quantity;
    page[l.kind] += l.quantity;
    page.total += l.quantity;
    lastDay = Math.max(lastDay, i * MONTH_DAYS + postingDays(l, m.drip).last);
  }));
  const credits = KINDS.reduce((n, k) => n + byKind[k] * terms.modules[k].credits, 0);
  return { modules, links: KINDS.reduce((n, k) => n + byKind[k], 0), byKind, pages, credits, missing: Math.max(0, credits - terms.balance), lastDay };
}
/** Links and credits of each month. */
export const monthTotals = (s: Strategy, b: BusinessSetup, terms: Terms) => s.months.map((m) => {
  const n = { citation: 0, niche: 0, city: 0 };
  liveLines(m, cityOpen(terms, b.city)).forEach((l) => { n[l.kind] += l.quantity; });
  return { id: m.id, ...n, total: KINDS.reduce((x, k) => x + n[k], 0), credits: KINDS.reduce((x, k) => x + n[k] * terms.modules[k].credits, 0) };
});
export const campaignName = (s: Strategy, b: BusinessSetup) => (s.name ?? (b.name.trim() && `${b.name.trim()} campaign`)).trim();
/** Blog links that use a target's anchors: a month's own main page, or a service page over the whole campaign. */
export const blogLinks = (months: Month[], page: string, open: boolean) =>
  months.reduce((n, m) => n + liveLines(m, open).reduce((x, l) => x + (l.kind !== "citation" && l.page === page ? l.quantity : 0), 0), 0);

/** Something that stops Step 2. `field` matches a `data-field`; `month` is the tab to open first. */
export type Issue = { field: string; text: string; month?: string };
export function checkStrategy(s: Strategy, b: BusinessSetup, terms: Terms): Issue[] {
  const issues: Issue[] = [], open = cityOpen(terms, b.city);
  const target = (t: Target, prefix: string, where: string, month?: string) => {
    if (!parseUrl(t.url ?? b.website)) issues.push({ field: `${prefix}-url`, text: `${where}: enter the full target URL, starting with https://`, month });
    if (mixTotal(t.mix) !== 100) issues.push({ field: `${prefix}-mix`, text: `${where}: the anchor percentages must add up to 100%.`, month });
    if (!hasKeywords(t)) issues.push({ field: `${prefix}-keywords`, text: `${where}: add at least one keyword to a type with a percentage.`, month });
  };
  s.months.forEach((m, i) => {
    const lines = liveLines(m, open), name = `Month ${i + 1}`;
    if (!lines.length) issues.push({ field: "modules", text: `${name}: add a module${s.months.length > 1 ? " or remove the month" : ""}.`, month: m.id });
    if (lines.some((l) => l.kind === "citation") && !parseUrl(b.website)) issues.push({ field: "modules", text: `${name}: citations need the website. Add it in Step 1.`, month: m.id });
    for (const k of KINDS) {
      const n = lines.reduce((x, l) => x + (l.kind === k ? l.quantity : 0), 0), { limit } = terms.modules[k];
      if (n > limit) issues.push({ field: "modules", text: `${name}: ${MODULES[k].label} has ${n} links. The limit is ${limit} a month.`, month: m.id });
    }
    if (blogLinks([m], "main", open)) target(m.target, "month", name, m.id);
  });
  s.pages.forEach((p, i) => { if (blogLinks(s.months, p.id, open)) target(p.target, p.id, p.name || `Service page ${i + 1}`); });
  return issues;
}

/** The strategy in a saved draft, or a new one when the draft has none or it cannot be read. */
export function readStrategy(v: unknown): Strategy {
  const s = v as Strategy;
  const okTarget = (t: Target) => ANCHORS.every((a) => Array.isArray(t.keywords[a.key]) && typeof t.mix[a.key] === "number");
  try {
    const ok = s.months.length > 0 && s.months.every((m) => okTarget(m.target) && m.lines.every((l) => l.kind in MODULES && l.quantity > 0)) && s.pages.every((p) => okTarget(p.target)) && s.months.some((m) => m.id === s.active);
    return ok ? { ...NEW_STRATEGY, ...s } : NEW_STRATEGY;
  } catch { return NEW_STRATEGY; }
}
