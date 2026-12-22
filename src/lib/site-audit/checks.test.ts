import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePage, robotsAllows, robotsRules, parseSitemap } from "./parse";
import { analyse, brandWords, nameSwap, sharesWord, type CheckPage } from "./checks";
import { severityOf, priorityOf } from "./catalogue";
import type { PageData } from "./types";

test("parsePage reads tags, headings, links and text", () => {
  const p = parsePage(`<!doctype html><html lang="en"><head><title>Plumber in Jaipur | Acme</title>
    <meta name="description" content="Fast plumbing &amp; repairs."><link rel="canonical" href="/x/"><meta name="viewport" content="width=device-width">
    <script type="application/ld+json">{"@type":"LocalBusiness"}</script></head><body>
    <svg><title>icon</title></svg><h1>Plumbing</h1><h3>Skipped</h3><h2></h2>
    <img src="a.jpg"><img src="b.jpg" alt="b" width="1" height="1">
    <a href="/about">About us</a><a href="https://other.com/">x</a><a rel="nofollow" href="/login">Login</a><a href="#top">top</a>
    <p>Hello world. This is a test page.</p></body></html>`);
  assert.equal(p.title, "Plumber in Jaipur | Acme");
  assert.equal(p.titleCount, 1);
  assert.equal(p.metaDescription, "Fast plumbing & repairs.");
  assert.equal(p.canonical, "/x/");
  assert.equal(p.lang, "en");
  assert.equal(p.viewport, true);
  assert.deepEqual(p.headings, [1, 1, 1, 0, 0, 0]);
  assert.deepEqual(p.skippedHeading, { from: 1, to: 3 });
  assert.equal(p.emptyHeadings, 1);
  assert.equal(p.imgCount, 2);
  assert.equal(p.imgMissingAlt, 1);
  assert.equal(p.imgMissingSize, 1);
  assert.equal(p.links.length, 3);
  assert.equal(p.links[2].nofollow, true);
  assert.deepEqual(p.structuredData, ["LocalBusiness"]);
});

test("robots.txt: the longest rule wins, Googlebot's own group first", () => {
  const r = robotsRules("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /private\nAllow: /private/ok\nSitemap: https://a.com/s.xml", "googlebot");
  assert.equal(robotsAllows(r, "/"), true);
  assert.equal(robotsAllows(r, "/private/x"), false);
  assert.equal(robotsAllows(r, "/private/ok/1"), true);
  assert.deepEqual(r.sitemaps, ["https://a.com/s.xml"]);
  const sm = parseSitemap("<urlset><url><loc>https://a.com/</loc><lastmod>2026-01-01</lastmod></url></urlset>");
  assert.equal(sm.urls[0].loc, "https://a.com/");
});

test("severity and priority follow the evidence tier", () => {
  assert.equal(severityOf("SERVER_ERROR"), "critical");
  assert.equal(severityOf("ORPHAN_PAGE"), "high");
  assert.equal(severityOf("AI_CRAWLERS_BLOCKED"), "medium");
  assert.equal(severityOf("TITLE_MISSING"), "medium");
  assert.equal(severityOf("IMG_MISSING_ALT"), "low");
  assert.equal(severityOf("LOW_WORD_COUNT"), null);
  assert.equal(priorityOf("SERVER_ERROR"), "P1");
  assert.equal(priorityOf("TITLE_MISSING"), "P2");
  assert.equal(priorityOf("IMG_MISSING_ALT"), "P3");
});

const base = (o: Partial<PageData> = {}): PageData => ({
  status: 200, title: "A good title for this page", metaDescription: "x".repeat(140), canonical: null, canonicalUrl: null, lang: "en", viewport: true, og: true,
  headings: [1, 2, 0, 0, 0, 0], h1s: ["Heading"], imgCount: 0, imgMissingAlt: 0, imgMissingSize: 0, out: [], words: 500, listItems: 3, responseMs: 200, ...o,
});
const page = (url: string, depth: number | null, data: PageData, inSitemap = false): CheckPage => ({ url, hash: url.slice(-16).padStart(16, "0"), depth, inSitemap, foundOn: "", data });

test("analyse: broken pages, duplicates, orphans and the health score", () => {
  const start = new URL("https://a.com/");
  const pages = [
    page("https://a.com/", 0, base({ out: ["https://a.com/b", "https://a.com/gone"], h1s: ["Home"], title: "Home of A" })),
    page("https://a.com/b", 1, base({ title: "Same title here", h1s: ["B"] })),
    page("https://a.com/c", null, base({ title: "Same title here", h1s: ["C"] }), true),
    page("https://a.com/gone", 1, { status: 500 }),
  ];
  const a = analyse({ pages, extras: { sitemap: { files: 1, urls: 2, badFiles: 0, badLastmod: 0, mixedHosts: false } }, truncated: false, start, ignores: [] });
  const codes = new Map(a.findings.map((f) => [f.code, f]));
  assert.equal(codes.get("SERVER_ERROR")?.count, 1);
  assert.equal(codes.get("BROKEN_INTERNAL_LINK")?.urls[0].url, "https://a.com/");
  assert.equal(codes.get("DUPLICATE_TITLE")?.count, 2);
  assert.equal(codes.get("ORPHAN_PAGE")?.urls[0].url, "https://a.com/c");
  // the orphan is a confirmed problem on 1 of the 3 pages read
  assert.equal(a.score, 67);
  assert.equal(a.summary.pages200, 3);
  assert.equal(a.summary.broken, 1);
});

test("analyse: ignored findings leave the counts", () => {
  const start = new URL("https://a.com/");
  const pages = [page("https://a.com/", 0, base({ lang: "" }))];
  const a = analyse({ pages, extras: {}, truncated: false, start, ignores: [{ code: "MISSING_LANG", urlHash: null }] });
  const f = a.findings.find((x) => x.code === "MISSING_LANG")!;
  assert.equal(f.count, 0);
  assert.equal(f.ignored, 1);
});

test("our rules: title boilerplate, title vs H1, a city swapped in a template", () => {
  assert.equal(sharesWord("Plumber in Jaipur | Acme", "Jaipur plumbing services"), true);
  assert.equal(sharesWord("Contact | Acme Plumbing", "Get in touch today"), false);
  // brand words (in half the site's titles) do not count; "careers" matches "career"
  assert.equal(sharesWord("Welcome | Acme", "Acme makes pipes", brandWords(["Welcome | Acme", "About | Acme", "Pipes | Acme"])), false);
  assert.equal(sharesWord("Careers at Acme | SEO Jobs", "Start your career here"), true);
  const p = (url: string, title: string) => page(url, 1, base({ title }));
  assert.equal(nameSwap(p("https://a.com/plumber-jaipur/", "Plumber in Jaipur"), p("https://a.com/plumber-udaipur/", "Plumber in Udaipur")), true);
  assert.equal(nameSwap(p("https://a.com/plumber-jaipur/", "Plumber in Jaipur"), p("https://a.com/about/", "About us")), false);
  // the differing word must be in the page's own title
  assert.equal(nameSwap(p("https://a.com/plumber-jaipur/", "Plumbing"), p("https://a.com/plumber-udaipur/", "Plumbing")), false);

  const start = new URL("https://a.com/");
  const out = Array.from({ length: 6 }, (_, i) => `https://a.com/p${i}`);
  const pages = [page("https://a.com/", 0, base({ out, title: "Home of A", h1s: ["Home of A"] })),
    ...out.map((u) => page(u, 1, base({ title: "Acme Plumbing", h1s: ["Acme Plumbing " + u.slice(-1)] })))];
  const codes = new Map(analyse({ pages, extras: {}, truncated: false, start, ignores: [] }).findings.map((f) => [f.code, f]));
  assert.equal(codes.get("TITLE_BOILERPLATE")?.count, 6);
  assert.equal(codes.has("DUPLICATE_TITLE"), false);
});
