import "server-only";
// The crawler: finds where the site lives, reads robots.txt and the sitemaps, then reads pages a few at a time.
// Every fetch goes through safe-fetch (public addresses only, size and time limits). It never posts anything.
import { createHash } from "node:crypto";
import tls from "node:tls";
import dns from "node:dns/promises";
import net from "node:net";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { FetchError, isBlockedIp, normalizeUrl, safeGet, safeGetOnce } from "@/lib/gmb/safe-fetch";
import { parsePage, parseSitemap, robotsAllows, robotsRules } from "./parse";
import type { PageData, RunExtras } from "./types";

/** Says who we are, and looks enough like a browser that ordinary firewalls let it read the pages. */
export const CRAWLER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 PitchGixBot/1.0";
const FILE = /\.(pdf|jpe?g|png|gif|webp|svg|ico|zip|rar|7z|gz|mp4|mp3|webm|mov|avi|docx?|xlsx?|pptx?|csv|txt|xml|json|js|css|woff2?|ttf|eot|exe|dmg|apk)$/i;
const TRACKING = /^(utm_[a-z]+|gclid|fbclid|msclkid|mc_cid|mc_eid|_ga|igshid|ref)$/i;

export const hashUrl = (u: string) => createHash("sha1").update(u).digest("hex").slice(0, 16);
export const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");

export type CrawlTarget = { origin: URL; host: string; rules: { allow: string[]; disallow: string[] } };

/** An internal link as the crawler stores it, or null for another site, a file or something not crawlable. */
export function internalUrl(href: string, base: URL, host: string): { url: string; tracking: boolean; otherHost: boolean } | null {
  let u: URL;
  try { u = new URL(href, base); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (bareHost(u.hostname) !== bareHost(host)) return null;
  if (FILE.test(u.pathname)) return null;
  u.hash = "";
  let tracking = false;
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) { u.searchParams.delete(k); tracking = true; }
  const otherHost = u.hostname.toLowerCase() !== host.toLowerCase() || u.protocol !== base.protocol;
  return { url: u.toString(), tracking, otherHost };
}

/** Follows redirects one hop at a time from what the person typed, to the address that answers. */
export async function resolveSite(domain: string): Promise<{ url: URL; hops: string[] }> {
  const hops: string[] = [];
  let lastError: Error | null = null;
  for (const scheme of ["https://", "http://"]) {
    let u = normalizeUrl(scheme + domain.replace(/^https?:\/\//i, ""));
    try {
      for (let i = 0; i <= 6; i++) {
        const r = await safeGetOnce(u, { ua: CRAWLER_UA, timeoutMs: 12_000, maxBytes: 200_000 });
        if (r.status >= 300 && r.status < 400 && r.headers.location) { hops.push(u.toString()); u = normalizeUrl(new URL(String(r.headers.location), u).toString()); continue; }
        return { url: u, hops };
      }
      throw new FetchError("The site redirects in a loop.");
    } catch (e) { lastError = e as Error; }
  }
  throw lastError ?? new FetchError("The site could not be reached.");
}

/** robots.txt and the sitemaps: adds the home page and every same-site sitemap address to the queue. */
export async function discover(runId: string, start: URL, maxPages: number): Promise<{ extras: Pick<RunExtras, "robots" | "sitemap">; rules: CrawlTarget["rules"] }> {
  const extras: Pick<RunExtras, "robots" | "sitemap"> = {};
  let robotsText = "";
  try {
    const r = await safeGet(new URL("/robots.txt", start), { ua: CRAWLER_UA, timeoutMs: 10_000, maxBytes: 500_000 });
    const found = r.status === 200 && !/<html/i.test(r.body.slice(0, 400));
    robotsText = found ? r.body : "";
    extras.robots = { status: r.status, found, sitemaps: [] };
  } catch (e) { extras.robots = { status: null, found: false, sitemaps: [], error: (e as Error).message }; }
  const rules = robotsRules(robotsText, "googlebot");
  extras.robots.sitemaps = rules.sitemaps.slice(0, 10);

  const home = start.toString();
  await db.insert(t.sitePages).values({ runId, url: home, hash: hashUrl(home), depth: 0 }).onConflictDoNothing();

  const files = rules.sitemaps.length ? rules.sitemaps.slice(0, 5) : [new URL("/sitemap.xml", start).toString(), new URL("/sitemap_index.xml", start).toString()];
  const seen = new Set<string>();
  const urls = new Map<string, string | null>();
  let read = 0, bad = 0, mixedHosts = false;
  while (files.length && read < 12 && urls.size < maxPages * 2) {
    const f = files.shift()!;
    if (seen.has(f)) continue;
    seen.add(f);
    try {
      const r = await safeGet(f, { ua: CRAWLER_UA, timeoutMs: 15_000, maxBytes: 8_000_000 });
      read++;
      if (r.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(r.body.slice(0, 3000))) { if (rules.sitemaps.length) bad++; continue; }
      const s = parseSitemap(r.body);
      files.push(...s.children.slice(0, 20));
      for (const x of s.urls) {
        let u: URL;
        try { u = new URL(x.loc); } catch { continue; }
        if (bareHost(u.hostname) !== bareHost(start.hostname)) continue;
        if (u.hostname !== start.hostname || u.protocol !== start.protocol) mixedHosts = true;
        if (urls.size < maxPages * 2) urls.set(u.toString().replace(/#.*$/, ""), x.lastmod);
      }
    } catch { if (rules.sitemaps.length) bad++; }
  }
  const badLastmod = [...urls.values()].filter((d) => d !== null && Number.isNaN(Date.parse(d))).length;
  extras.sitemap = { files: read - bad, urls: urls.size, badFiles: bad, badLastmod, mixedHosts };
  const rows = [...urls.keys()].map((url) => ({ runId, url, hash: hashUrl(url), depth: url === home ? 0 : null, inSitemap: true }));
  for (let i = 0; i < rows.length; i += 500) {
    await db.insert(t.sitePages).values(rows.slice(i, i + 500))
      .onConflictDoUpdate({ target: [t.sitePages.runId, t.sitePages.hash], set: { inSitemap: true } });
  }
  return { extras, rules };
}

// ---------- reading one page ----------

function minhash(text: string): number[] | undefined {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  if (words.length < 50) return undefined;
  const sig = new Array<number>(32).fill(0xffffffff);
  for (let i = 0; i + 5 <= words.length; i++) {
    let h = 0x811c9dc5;
    for (const ch of words.slice(i, i + 5).join(" ")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    for (let k = 0; k < 32; k++) {
      const v = Math.imul(h ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b) >>> 0;
      if (v < sig[k]) sig[k] = v;
    }
  }
  return sig;
}

/** Reads one queued address and queues the internal pages it links to. */
export async function readPage(runId: string, page: { id: string; url: string; depth: number | null }, target: CrawlTarget, capReached: boolean): Promise<void> {
  const u = new URL(page.url);
  if (!robotsAllows(target.rules, u.pathname + u.search)) {
    await db.update(t.sitePages).set({ done: true, data: { status: null, blocked: true } }).where(eq(t.sitePages.id, page.id));
    return;
  }
  const started = Date.now();
  let data: PageData;
  const found: { url: string; depth: number | null; foundOn: string }[] = [];
  try {
    const r = await safeGetOnce(u, { ua: CRAWLER_UA, timeoutMs: 12_000, maxBytes: 2_500_000 });
    const responseMs = Date.now() - started;
    const contentType = String(r.headers["content-type"] || "");
    const xRobots = String(r.headers["x-robots-tag"] || "").toLowerCase();
    data = { status: r.status, responseMs, bytes: Buffer.byteLength(r.body), contentType, xRobots: xRobots || undefined };
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      let to: string | null = null;
      try { to = new URL(String(r.headers.location), u).toString(); } catch { /* broken Location header */ }
      data.redirectTo = to ?? String(r.headers.location);
      const inner = to ? internalUrl(to, u, target.host) : null;
      if (inner) found.push({ url: inner.url, depth: page.depth, foundOn: page.url });
    } else if (r.status === 200 && /html/i.test(contentType || "text/html")) {
      const p = parsePage(r.body);
      const out = new Map<string, { anchor: string; nofollow: boolean }>();
      let external = 0, nofollowInternal = 0, mixedHostLinks = 0, trackingLinks = 0;
      for (const l of p.links) {
        const inner = internalUrl(l.href, u, target.host);
        if (!inner) { if (/^https?:/i.test(l.href)) external++; continue; }
        if (inner.tracking) trackingLinks++;
        if (inner.otherHost) mixedHostLinks++;
        if (l.nofollow) nofollowInternal++;
        if (inner.url !== page.url && !out.has(inner.url)) out.set(inner.url, { anchor: l.image ? "" : l.anchor, nofollow: l.nofollow });
      }
      let canonicalUrl: string | null = null;
      if (p.canonical) { try { canonicalUrl = new URL(p.canonical, u).toString(); } catch { canonicalUrl = null; } }
      const outList = [...out.keys()].slice(0, 300);
      data = {
        ...data,
        title: p.title, titleCount: p.titleCount, metaDescription: p.metaDescription, robotsMeta: p.robotsMeta, canonical: p.canonical, canonicalUrl,
        lang: p.lang, viewport: p.viewport, og: p.og, headings: p.headings, h1s: p.h1s, h2s: p.h2s, emptyHeadings: p.emptyHeadings, skippedHeading: p.skippedHeading,
        imgCount: p.imgCount, imgMissingAlt: p.imgMissingAlt, imgMissingSize: p.imgMissingSize, images: p.images.slice(0, 20).map((s) => { try { return new URL(s, u).toString(); } catch { return s; } }),
        out: outList, outAnchors: Object.fromEntries(outList.slice(0, 150).map((k) => [k, out.get(k)!])),
        linksOutExternal: external, nofollowInternal, mixedHostLinks, trackingLinks, mixedContent: u.protocol === "https:" ? p.mixedContent : 0,
        structuredData: p.structuredData, words: p.words, sentences: p.sentences, avgSentence: p.avgSentence, longSentPct: p.longSentPct,
        readingGrade: p.readingGrade, listItems: p.listItems, modified: p.modified, jsShell: p.jsShell,
        textHash: p.words >= 20 ? createHash("sha1").update(p.text.toLowerCase().replace(/\s+/g, " ")).digest("hex").slice(0, 16) : undefined,
        sig: minhash(p.text),
      };
      const noFollowPage = /\bnofollow\b|\bnone\b/.test(`${p.robotsMeta},${xRobots}`);
      if (!noFollowPage && !capReached) for (const url of outList) if (!out.get(url)!.nofollow) found.push({ url, depth: page.depth === null ? null : page.depth + 1, foundOn: page.url });
    }
  } catch (e) {
    data = { status: null, error: (e as Error).message.slice(0, 200), responseMs: Date.now() - started };
  }
  await db.update(t.sitePages).set({ done: true, data }).where(eq(t.sitePages.id, page.id));
  if (found.length) {
    const rows = found.map((f) => ({ runId, url: f.url, hash: hashUrl(f.url), depth: f.depth, foundOn: f.foundOn }));
    for (let i = 0; i < rows.length; i += 300) {
      await db.insert(t.sitePages).values(rows.slice(i, i + 300)).onConflictDoUpdate({
        target: [t.sitePages.runId, t.sitePages.hash],
        // a sitemap-only page that a link now reaches gets its depth; foundOn keeps the first page that linked here
        set: { depth: sql`least(${t.sitePages.depth}, excluded.depth)`, foundOn: sql`case when ${t.sitePages.foundOn} = '' then excluded.found_on else ${t.sitePages.foundOn} end` },
      });
    }
  }
}

/** The next queued addresses: linked pages by depth first, sitemap-only pages last. */
export async function nextQueued(runId: string, n: number) {
  return db.select({ id: t.sitePages.id, url: t.sitePages.url, depth: t.sitePages.depth }).from(t.sitePages)
    .where(and(eq(t.sitePages.runId, runId), eq(t.sitePages.done, false)))
    .orderBy(sql`${t.sitePages.depth} asc nulls last`, asc(t.sitePages.url)).limit(n);
}

// ---------- the site as a whole ----------

/** HTTPS, the certificate's days left, the security headers of the home page and whether http:// moves to https://. */
export async function checkSecurity(start: URL): Promise<NonNullable<RunExtras["security"]>> {
  const out: NonNullable<RunExtras["security"]> = { https: start.protocol === "https:", httpRedirects: null, certDaysLeft: null, headers: {} };
  try {
    const r = await safeGetOnce(start, { ua: CRAWLER_UA, timeoutMs: 12_000, maxBytes: 300_000 });
    const h = r.headers;
    out.headers = {
      hsts: !!h["strict-transport-security"], csp: !!h["content-security-policy"], xFrame: !!h["x-frame-options"] || /frame-ancestors/i.test(String(h["content-security-policy"] || "")),
      xContentType: /nosniff/i.test(String(h["x-content-type-options"] || "")), referrerPolicy: !!h["referrer-policy"], permissionsPolicy: !!h["permissions-policy"],
    };
  } catch (e) { out.error = (e as Error).message; }
  if (out.https) {
    try {
      const http = new URL(start); http.protocol = "http:";
      const r = await safeGetOnce(http, { ua: CRAWLER_UA, timeoutMs: 10_000, maxBytes: 100_000 });
      out.httpRedirects = r.status >= 300 && r.status < 400 && /^https:/i.test(new URL(String(r.headers.location || ""), http).protocol);
    } catch { out.httpRedirects = null; }
    out.certDaysLeft = await certDays(start.hostname).catch(() => null);
  }
  return out;
}

async function certDays(host: string): Promise<number | null> {
  const addrs = await dns.lookup(host, { all: true });
  const pick = addrs.find((a) => a.family === 4) ?? addrs[0];
  // the same rule as page fetches: only a public address is contacted
  if (!pick || !net.isIP(pick.address) || addrs.some((a) => isBlockedIp(a.address))) return null;
  return new Promise((resolve) => {
    const s = tls.connect({ host: pick.address, port: 443, servername: host, timeout: 8000 }, () => {
      const c = s.getPeerCertificate();
      s.end();
      resolve(c?.valid_to ? Math.floor((Date.parse(c.valid_to) - Date.now()) / 86_400_000) : null);
    });
    s.on("error", () => resolve(null));
    s.on("timeout", () => { s.destroy(); resolve(null); });
  });
}

/** Up to 30 different images the pages use: which ones do not load. */
export async function checkImages(pages: { url: string; data: PageData | null }[]): Promise<NonNullable<RunExtras["brokenImages"]>> {
  const seen = new Map<string, string>();
  for (const p of pages) for (const src of p.data?.images ?? []) if (!seen.has(src) && /^https?:/i.test(src) && seen.size < 30) seen.set(src, p.url);
  const broken: NonNullable<RunExtras["brokenImages"]> = [];
  const list = [...seen.entries()];
  for (let i = 0; i < list.length; i += 6) {
    await Promise.all(list.slice(i, i + 6).map(async ([src, page]) => {
      try {
        const r = await safeGet(src, { ua: CRAWLER_UA, timeoutMs: 8000, maxBytes: 2000 });
        if (r.status >= 400) broken.push({ url: src, page, status: r.status });
      } catch (e) { if (!(e instanceof FetchError) || !/not a public website|not valid/i.test(e.message)) broken.push({ url: src, page, status: null }); }
    }));
  }
  return broken;
}
