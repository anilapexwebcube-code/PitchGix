// Every site audit check, run once over all the pages a crawl read. Pure: no network, no database.
import { CATEGORIES, ISSUES, SEVERITY, issue, severityOf } from "./catalogue";
import type { CategoryGrade, Finding, FindingUrl, PageData, RunExtras, RunSummary } from "./types";

export type CheckPage = { url: string; hash: string; depth: number | null; inSitemap: boolean; foundOn: string; data: PageData | null };
type Ignore = { code: string; urlHash: string | null };

const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
const noTrail = (u: string) => u.replace(/\/$/, "");
export const isNoindex = (d: PageData | null) => !!d && /\bnoindex\b|\bnone\b/.test(`${d.robotsMeta ?? ""},${d.xRobots ?? ""}`);
export const isRead = (d: PageData | null): d is PageData => !!d && d.status === 200 && Array.isArray(d.headings);
export const isBroken = (d: PageData | null) => !!d && !d.blocked && (d.status === null || d.status >= 400);
export const isRedirect = (d: PageData | null) => !!d && d.status !== null && d.status >= 300 && d.status < 400;

/** Why a read page cannot appear in Google ("" = it can). */
export function notIndexableReason(p: CheckPage): string {
  const d = p.data;
  if (!d) return "Not read";
  if (d.blocked) return "Blocked by robots.txt";
  if (d.status === null) return "No answer";
  if (d.status >= 300 && d.status < 400) return "Redirects";
  if (d.status !== 200) return `HTTP ${d.status}`;
  if (isNoindex(d)) return "Noindex";
  if (d.canonicalUrl && noTrail(d.canonicalUrl) !== noTrail(p.url)) return "Canonical points elsewhere";
  return "";
}

/** Links in (from pages we read) and who links here, for every address. */
export function linkGraph(pages: CheckPage[]) {
  const inbound = new Map<string, number>();
  const from = new Map<string, { url: string; anchor: string; nofollow: boolean }[]>();
  for (const p of pages) {
    if (!isRead(p.data)) continue;
    for (const to of p.data.out ?? []) {
      inbound.set(to, (inbound.get(to) ?? 0) + 1);
      const list = from.get(to) ?? [];
      if (list.length < 100) { const a = p.data.outAnchors?.[to]; list.push({ url: p.url, anchor: a?.anchor ?? "", nofollow: !!a?.nofollow }); }
      from.set(to, list);
    }
  }
  return { inbound, from };
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function analyse({ pages, extras, truncated, start, ignores }: { pages: CheckPage[]; extras: RunExtras; truncated: boolean; start: URL; ignores: Ignore[] }) {
  const byUrl = new Map(pages.map((p) => [p.url, p]));
  const found = new Map<string, Finding>();
  const add = (code: string, p: CheckPage | null, detail?: FindingUrl["detail"]) => {
    const f = found.get(code) ?? { code, count: 0, urls: [] };
    f.count++;
    if (f.urls.length < 200) f.urls.push({ url: p?.url ?? start.toString(), hash: p?.hash ?? "site", ...(detail ? { detail } : {}) });
    found.set(code, f);
  };
  const site = (code: string, detail?: FindingUrl["detail"]) => { found.set(code, { code, count: 1, urls: [{ url: start.toString(), hash: "site", ...(detail ? { detail } : {}) }] }); };

  const home = pages.find((p) => p.depth === 0) ?? null;
  const read = pages.filter((p) => isRead(p.data));
  const { inbound } = linkGraph(pages);

  // ----- the site as a whole -----
  if (home?.data && (home.data.blocked || [401, 403, 429, 503].includes(home.data.status ?? 0))) site("HOMEPAGE_BLOCKED", { status: home.data.blocked ? "robots.txt" : home.data.status ?? 0 });
  if ((extras.robots?.status ?? 0) >= 500) site("ROBOTS_ERROR", { status: extras.robots!.status! });
  if (extras.sitemap && extras.sitemap.urls === 0) site("SITEMAP_MISSING");
  if (extras.sitemap?.badLastmod) site("SITEMAP_LASTMOD_BAD", { count: extras.sitemap.badLastmod });
  if (extras.sitemap?.mixedHosts) site("SITEMAP_MIXED_HOSTS");
  if (extras.sitemap?.badFiles) site("SITEMAP_FILE_ERROR", { count: extras.sitemap.badFiles });
  if (isRead(home?.data ?? null) && home!.data!.jsShell) site("JS_DEPENDENT_SITE");
  else if (isRead(home?.data ?? null) && (home!.data!.out?.length ?? 0) < 2 && read.length <= 2) site("JS_NAVIGATION", { links: home!.data!.out?.length ?? 0 });
  if (extras.ai && "open" in extras.ai && extras.ai.open < extras.ai.total) site("AI_CRAWLERS_BLOCKED", { blocked: extras.ai.total - extras.ai.open, tested: extras.ai.total });

  // ----- every address -----
  for (const p of pages) {
    const d = p.data;
    if (!d) continue;
    if (d.status !== null && d.status >= 500) add("SERVER_ERROR", p, { status: d.status });
    else if (d.status === null && !d.blocked) add("UNREACHABLE", p, d.error ? { error: d.error.slice(0, 80) } : undefined);
    else if (d.status === 404 || d.status === 410) add("FOUR_OH_FOUR_PAGES", p, { status: d.status });
    if (p.inSitemap) {
      if (d.blocked) add("BLOCKED_IN_SITEMAP", p);
      else if (isNoindex(d)) add("NOINDEX_IN_SITEMAP", p);
      if (d.status !== null && d.status >= 400 && d.status < 500) add("SITEMAP_URL_NOT_FOUND", p, { status: d.status });
      if (isRedirect(d)) add("SITEMAP_URL_REDIRECTS", p, d.redirectTo ? { to: d.redirectTo } : undefined);
    }
    if (isRedirect(d) && p.depth !== null) {
      // follow the chain through what we read
      let hops = 1, at = d.redirectTo ?? "";
      const seen = new Set([p.url]);
      while (at && !seen.has(at) && hops < 10) {
        seen.add(at);
        const n = byUrl.get(at)?.data;
        if (!isRedirect(n ?? null)) break;
        hops++; at = n!.redirectTo ?? "";
      }
      if (hops > 3) add("REDIRECT_CHAIN", p, { hops, to: at });
      const linked = inbound.get(p.url) ?? 0;
      if (linked) add("INTERNAL_LINK_TO_REDIRECT", p, { linkedFrom: linked, to: d.redirectTo ?? "" });
    }
  }

  // ----- pages we read -----
  const titles = new Map<string, CheckPage[]>(), descs = new Map<string, CheckPage[]>(), h1s = new Map<string, CheckPage[]>(), texts = new Map<string, CheckPage[]>();
  const group = (m: Map<string, CheckPage[]>, k: string | null | undefined, p: CheckPage) => { const key = (k ?? "").trim().toLowerCase(); if (key) m.set(key, [...(m.get(key) ?? []), p]); };
  const now = Date.now();
  for (const p of read) {
    const d = p.data!;
    const indexable = !notIndexableReason(p);
    if (!d.viewport) add("VIEWPORT_MISSING", p);
    if (d.canonical === null || d.canonical === undefined) add("CANONICAL_MISSING", p);
    else {
      if (!/^https?:\/\//i.test(d.canonical)) add("CANONICAL_RELATIVE", p, { canonical: d.canonical.slice(0, 120) });
      const c = d.canonicalUrl;
      if (c && noTrail(c) !== noTrail(p.url)) {
        let host = "";
        try { host = new URL(c).hostname; } catch { host = ""; }
        if (host && bare(host) !== bare(start.hostname)) add("CANONICAL_CROSS_DOMAIN", p, { canonical: c });
        else {
          const tgt = byUrl.get(c) ?? byUrl.get(c.endsWith("/") ? c.slice(0, -1) : c + "/");
          if (tgt?.data) {
            if (isBroken(tgt.data)) add("CANONICAL_TO_BROKEN", p, { canonical: c, status: tgt.data.status ?? 0 });
            else if (isRedirect(tgt.data)) add("CANONICAL_TO_REDIRECT", p, { canonical: c });
            else if (isNoindex(tgt.data)) add("CANONICAL_TO_NOINDEX", p, { canonical: c });
          }
        }
      }
    }
    if (!truncated && p.depth === null && p.url !== home?.url && !(inbound.get(p.url))) add("ORPHAN_PAGE", p);
    if (!truncated && p.depth !== null && p.depth > 3) add("DEEP_PAGE", p, { depth: p.depth });
    const broken = (d.out ?? []).filter((u) => isBroken(byUrl.get(u)?.data ?? null)).length;
    if (broken) add("BROKEN_INTERNAL_LINK", p, { count: broken });
    if (d.nofollowInternal) add("INTERNAL_NOFOLLOW", p, { count: d.nofollowInternal });
    if (d.mixedHostLinks) add("MIXED_HOST_LINKS", p, { count: d.mixedHostLinks });
    if (d.trackingLinks) add("TRACKING_PARAMS_INTERNAL", p, { count: d.trackingLinks });

    if (!d.title) add("TITLE_MISSING", p);
    else if (d.title.length > 65) add("TITLE_LENGTH", p, { length: d.title.length, title: d.title.slice(0, 120) });
    if (!d.metaDescription) add("META_DESCRIPTION_MISSING", p);
    else if (d.metaDescription.length < 120 || d.metaDescription.length > 160) add("META_DESCRIPTION_LENGTH", p, { length: d.metaDescription.length });
    const h = d.headings ?? [0, 0, 0, 0, 0, 0];
    if (!h[0]) add("H1_MISSING", p);
    else if (h[0] > 1) add("MULTIPLE_H1", p, { h1Count: h[0] });
    if (d.emptyHeadings) add("EMPTY_HEADING", p, { count: d.emptyHeadings });
    if (d.skippedHeading) add("SKIPPED_HEADING_LEVEL", p, { from: d.skippedHeading.from, to: d.skippedHeading.to });
    if (!d.lang) add("MISSING_LANG", p);
    if (d.imgMissingAlt) add("IMG_MISSING_ALT", p, { missing: d.imgMissingAlt, total: d.imgCount ?? 0 });
    if (d.imgMissingSize) add("IMG_MISSING_DIMENSIONS", p, { missing: d.imgMissingSize, total: d.imgCount ?? 0 });
    if (!d.og) add("OG_MISSING", p);
    if (d.structuredData?.some((x) => /^(FAQPage|HowTo)$/i.test(x))) add("FAQ_SCHEMA_OBSOLETE", p);
    if (p === home && !d.structuredData?.length) add("MISSING_STRUCTURED_DATA", p);
    if ((d.mixedContent ?? 0) > 0 || (start.protocol === "https:" && p.url.startsWith("http:"))) add("HTTP_ON_HTTPS_SITE", p, { count: d.mixedContent ?? 0 });
    if ((d.responseMs ?? 0) > 2000) add("SLOW_RESPONSE", p, { ms: d.responseMs! });

    const words = d.words ?? 0;
    if (d.readingGrade !== null && d.readingGrade !== undefined && d.readingGrade >= 15 && words >= 200) add("HARD_TO_READ", p, { grade: d.readingGrade, avgSentence: d.avgSentence ?? 0 });
    const headingCount = h.reduce((a, b) => a + b, 0);
    const per1k = words ? Math.round((headingCount / words) * 1000 * 10) / 10 : 0;
    if (words >= 400 && per1k < 2 && !d.listItems) add("WALL_OF_TEXT", p, { words, headingsPer1k: per1k });
    const t = d.modified ? Date.parse(d.modified) : NaN;
    if (Number.isFinite(t) && now - t > 2 * 365 * 86_400_000) add("STALE_CONTENT_HINT", p, { yearsOld: Math.floor((now - t) / (365 * 86_400_000)) });
    if (indexable && words < 300) add("LOW_WORD_COUNT", p, { words });

    if (indexable) {
      group(titles, d.title, p); group(descs, d.metaDescription, p); group(h1s, d.h1s?.[0], p);
      if (d.textHash && words >= 50) group(texts, d.textHash, p);
    }
  }
  for (const [, ps] of titles) if (ps.length > 1) for (const p of ps) add("DUPLICATE_TITLE", p, { sharedBy: ps.length });
  for (const [, ps] of descs) if (ps.length > 1) for (const p of ps) add("DUPLICATE_META_DESCRIPTION", p, { sharedBy: ps.length });
  for (const [, ps] of h1s) if (ps.length > 1) for (const p of ps) add("DUPLICATE_H1", p, { sharedBy: ps.length });
  const exact = new Set<string>();
  for (const [, ps] of texts) if (ps.length > 1) for (const p of ps) { exact.add(p.url); add("EXACT_DUPLICATE_PAGES", p, { groupSize: ps.length }); }
  // near copies: min-hash similarity of the page text
  const sigs = read.filter((p) => p.data!.sig && !exact.has(p.url) && !notIndexableReason(p));
  const best = new Map<string, number>();
  for (let i = 0; i < sigs.length; i++) for (let j = i + 1; j < sigs.length; j++) {
    const a = sigs[i].data!.sig!, b = sigs[j].data!.sig!;
    let same = 0;
    for (let k = 0; k < 32; k++) if (a[k] === b[k]) same++;
    const sim = same / 32;
    if (sim >= 0.9) { for (const p of [sigs[i], sigs[j]]) best.set(p.url, Math.max(best.get(p.url) ?? 0, sim)); }
  }
  for (const p of sigs) { const s = best.get(p.url); if (s) add("NEAR_DUPLICATE_PAGES", p, { similarity: Math.round(s * 100) }); }
  for (const b of extras.brokenImages ?? []) { const p = byUrl.get(b.page); if (p) add("BROKEN_IMAGE", p, { image: b.url.slice(0, 200), status: b.status ?? 0 }); }

  // ----- ignored by the user -----
  const findings: Finding[] = [];
  for (const f of found.values()) {
    if (ignores.some((i) => i.code === f.code && i.urlHash === null)) { findings.push({ ...f, count: 0, urls: [], ignored: f.count }); continue; }
    const hidden = new Set(ignores.filter((i) => i.code === f.code && i.urlHash).map((i) => i.urlHash!));
    const urls = f.urls.filter((u) => !hidden.has(u.hash));
    const gone = f.urls.length - urls.length;
    findings.push({ ...f, urls, count: f.count - gone, ...(gone ? { ignored: gone } : {}) });
  }
  const rank = (c: string) => { const s = severityOf(c); return s ? ["critical", "high", "medium", "low"].indexOf(s) : 9; };
  findings.sort((a, b) => rank(a.code) - rank(b.code) || b.count - a.count);

  // ----- scores -----
  const pages200 = read.length;
  const active = findings.filter((f) => f.count > 0 && severityOf(f.code));
  const pageSev = new Map<string, number>();
  for (const f of active) {
    if (issue(f.code).sitewide) continue;
    const s = rank(f.code);
    for (const u of f.urls) pageSev.set(u.hash, Math.min(pageSev.get(u.hash) ?? 9, s));
  }
  const confirmedPages = new Set<string>();
  for (const f of active) if (issue(f.code).tier === "confirmed" && !issue(f.code).sitewide) for (const u of f.urls) confirmedPages.add(u.hash);
  const homeBlocked = found.has("HOMEPAGE_BLOCKED");
  const readHashes = new Set(read.map((p) => p.hash));
  const score = homeBlocked || !pages200 ? null : Math.round((100 * [...readHashes].filter((h) => !confirmedPages.has(h)).length) / pages200);

  const grades: CategoryGrade[] = CATEGORIES.map((key) => {
    const mine = active.filter((f) => issue(f.code).category === key);
    let penalty = 0, pagesHit = 0;
    for (const f of mine) {
      const share = issue(f.code).sitewide ? 1 : Math.min(1, f.count / Math.max(1, pages200));
      penalty += SEVERITY[severityOf(f.code)!].weight * (0.4 + 0.6 * Math.sqrt(share));
      pagesHit += f.count;
    }
    let note: string | undefined;
    if (key === "speed") {
      const s = extras.speed;
      if (s && "performance" in s) {
        if ((s.lcp ?? 0) > 4000) penalty += 30; else if ((s.lcp ?? 0) > 2500) penalty += 15;
        if ((s.tbt ?? 0) > 600) penalty += 20; else if ((s.tbt ?? 0) > 200) penalty += 10;
        if ((s.cls ?? 0) > 0.25) penalty += 20; else if ((s.cls ?? 0) > 0.1) penalty += 10;
      } else note = "Lab speed not measured; server response only.";
    }
    if (key === "security") {
      const s = extras.security;
      if (s) {
        if (!s.https) penalty += 50;
        if (s.certDaysLeft !== null && s.certDaysLeft <= 14) penalty += 25;
        penalty += 5 * Object.values(s.headers).filter((v) => !v).length;
      }
    }
    if (key === "ai") {
      const a = extras.ai;
      if (a && "open" in a) return { key, score: Math.round((a.open / Math.max(1, a.total)) * 100), checks: mine.length, pages: pagesHit };
      return { key, score: null, checks: 0, pages: 0, note: "Not measured" };
    }
    return { key, score: Math.max(0, Math.min(100, Math.round(100 - penalty))), checks: mine.length, pages: pagesHit, ...(note ? { note } : {}) };
  });

  const words = read.map((p) => p.data!.words ?? 0), times = read.map((p) => p.data!.responseMs ?? 0);
  const outs = read.map((p) => (p.data!.out ?? []).length);
  const inb = read.map((p) => inbound.get(p.url) ?? 0);
  const top = active[0];
  const summary: RunSummary = {
    pages200,
    errorsPages: [...pageSev.values()].filter((s) => s <= 1).length,
    warningPages: [...pageSev.values()].filter((s) => s >= 2 && s < 9).length,
    indexable: read.filter((p) => !notIndexableReason(p)).length,
    broken: pages.filter((p) => isBroken(p.data)).length,
    orphans: read.filter((p) => p.url !== home?.url && !(inbound.get(p.url))).length,
    h1Problems: read.filter((p) => (p.data!.headings?.[0] ?? 0) !== 1).length,
    avgWords: words.length ? Math.round(words.reduce((a, b) => a + b, 0) / words.length) : 0,
    avgResponse: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0,
    grades,
    headline: homeBlocked ? "We could not read the home page, so nothing below is a full picture."
      : top ? `Biggest problem: ${issue(top.code).title.charAt(0).toLowerCase()}${issue(top.code).title.slice(1)}, ${issue(top.code).sitewide ? "across the whole site" : `on ${top.count} ${top.count === 1 ? "page" : "pages"}`}.`
      : "No blocking problems found on the pages we read.",
  };
  const internalLinks = { total: outs.reduce((a, b) => a + b, 0), median: median(inb), orphans: summary.orphans, nofollowed: read.reduce((a, p) => a + (p.data!.nofollowInternal ?? 0), 0) };
  return { findings, score, summary, internalLinks };
}

/** Checks that ran and found nothing, and those we could not run, for the "passed" list. */
export function passedChecks(findings: Finding[], truncated: boolean) {
  const hit = new Set(findings.filter((f) => f.count > 0 || f.ignored).map((f) => f.code));
  return Object.entries(ISSUES).filter(([code, d]) => !hit.has(code) && d.tier !== "disputed").map(([code, d]) => ({
    code, title: d.title, severity: severityOf(code),
    notRun: d.needs ?? (truncated && (code === "ORPHAN_PAGE" || code === "DEEP_PAGE") ? "the crawl was cut short at the page limit" : ""),
  }));
}
