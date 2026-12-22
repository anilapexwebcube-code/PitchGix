// Reads one HTML page for the site audit: tags, headings, links, images and the text itself.
// Plain string work (no DOM), so it runs anywhere and a broken page cannot throw.

export type PageLink = { href: string; anchor: string; nofollow: boolean; image: boolean };
export type ParsedPage = {
  title: string | null;
  titleCount: number;
  metaDescription: string | null;
  robotsMeta: string;
  canonical: string | null;
  lang: string;
  viewport: boolean;
  og: boolean;
  headings: number[]; // count of H1..H6
  h1s: string[];
  h2s: string[];
  emptyHeadings: number;
  skippedHeading: { from: number; to: number } | null;
  imgCount: number;
  imgMissingAlt: number;
  imgMissingSize: number;
  images: string[];
  links: PageLink[];
  mixedContent: number;
  structuredData: string[]; // schema.org types found in JSON-LD, or "microdata"
  words: number;
  sentences: number;
  avgSentence: number;
  longSentPct: number;
  readingGrade: number | null;
  listItems: number;
  modified: string | null; // a date the page says it was updated or published
  jsShell: boolean; // almost no text, but an app container and scripts: the page is built in the browser
  text: string;
};

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®" };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}
const clean = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

export function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "").trim() : null;
}

function metaContent(head: string, key: string, by: "name" | "property" = "name"): string | null {
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const v = attr(m[0], by);
    if (v && v.toLowerCase() === key) return attr(m[0], "content");
  }
  return null;
}

function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

export function parsePage(html: string): ParsedPage {
  const noComments = html.replace(/<!--[\s\S]*?-->/g, " ");
  const headEnd = noComments.search(/<\/head>/i);
  const head = headEnd > 0 ? noComments.slice(0, headEnd) : noComments;

  // <title> inside an inline SVG is a picture's label, not the page title
  const titles = [...noComments.replace(/<svg\b[\s\S]*?<\/svg>/gi, " ").matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)];
  const title = titles.length ? clean(titles[0][1]) : null;
  const metaDescription = metaContent(head, "description");
  const robotsMeta = [metaContent(head, "robots"), metaContent(head, "googlebot")].filter(Boolean).join(", ").toLowerCase();
  let canonical: string | null = null;
  for (const m of noComments.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(m[0], "rel") || "").toLowerCase().split(/\s+/);
    if (rel.includes("canonical")) { canonical = attr(m[0], "href"); break; }
  }
  const htmlTag = /<html\b[^>]*>/i.exec(noComments)?.[0] ?? "";
  const lang = attr(htmlTag, "lang") || "";
  const viewport = !!metaContent(head, "viewport");
  const og = !!(metaContent(head, "og:title", "property") || metaContent(head, "og:image", "property"));

  // the body, without scripts, styles and templates, for headings, links and text
  const bodyStart = noComments.search(/<body\b/i);
  const body = (bodyStart >= 0 ? noComments.slice(bodyStart) : noComments)
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, " ");

  const headings = [0, 0, 0, 0, 0, 0];
  const h1s: string[] = [], h2s: string[] = [];
  let emptyHeadings = 0, skippedHeading: ParsedPage["skippedHeading"] = null, last = 0;
  for (const m of body.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const level = Number(m[1]);
    const text = clean(m[2]);
    headings[level - 1]++;
    if (!text && !/<img\b[^>]*\balt\s*=\s*["'][^"']+/i.test(m[2])) emptyHeadings++;
    if (level === 1 && h1s.length < 10) h1s.push(text);
    if (level === 2 && h2s.length < 30) h2s.push(text);
    if (last && level > last + 1 && !skippedHeading) skippedHeading = { from: last, to: level };
    last = level;
  }

  let imgCount = 0, imgMissingAlt = 0, imgMissingSize = 0;
  const images: string[] = [];
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const src = attr(m[0], "src") || attr(m[0], "data-src");
    if (src?.startsWith("data:")) continue;
    imgCount++;
    if (attr(m[0], "alt") === null) imgMissingAlt++;
    if (attr(m[0], "width") === null || attr(m[0], "height") === null) imgMissingSize++;
    if (src && images.length < 40) images.push(src);
  }

  const links: PageLink[] = [];
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(`<a ${m[1]}>`, "href");
    if (!href || /^(#|javascript:|mailto:|tel:|sms:|data:)/i.test(href)) continue;
    const rel = (attr(`<a ${m[1]}>`, "rel") || "").toLowerCase();
    const anchor = clean(m[2]).slice(0, 120);
    links.push({ href, anchor, nofollow: /\bnofollow\b/.test(rel), image: !anchor && /<img\b/i.test(m[2]) });
    if (links.length >= 600) break;
  }

  let mixedContent = 0;
  for (const m of noComments.matchAll(/<(img|script|iframe|source|video|audio)\b[^>]*\ssrc\s*=\s*["']?http:\/\//gi)) if (m) mixedContent++;
  for (const m of noComments.matchAll(/<link\b[^>]*>/gi)) if (/stylesheet/i.test(attr(m[0], "rel") || "") && /^http:\/\//i.test(attr(m[0], "href") || "")) mixedContent++;

  const structuredData: string[] = [];
  for (const m of noComments.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const t of m[1].matchAll(/"@type"\s*:\s*(?:"([^"]+)"|\[([^\]]*)\])/g)) {
      for (const one of (t[1] ?? t[2].replace(/"/g, "")).split(",").map((x) => x.trim()).filter(Boolean)) if (!structuredData.includes(one) && structuredData.length < 20) structuredData.push(one);
    }
  }
  if (!structuredData.length && /\sitemscope\b/i.test(body)) structuredData.push("microdata");

  const listItems = (body.match(/<li\b/gi) || []).length;
  const text = clean(body.replace(/<(nav|header|footer)\b[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|div|li|h[1-6]|td|br|section|article)>/gi, ". "));
  const wordList = text.match(/[A-Za-z\u00C0-\u024F\u0900-\u097F][A-Za-z\u00C0-\u024F\u0900-\u097F'’-]*/g) || [];
  const words = wordList.length;
  const sentenceList = text.split(/[.!?।]+(?:\s|$)/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 3);
  const sentences = sentenceList.length;
  const avgSentence = sentences ? Math.round((words / sentences) * 10) / 10 : 0;
  const longSentPct = sentences ? Math.round((sentenceList.filter((s) => s.split(/\s+/).length > 25).length / sentences) * 100) : 0;
  const latin = wordList.filter((w) => /^[A-Za-z'’-]+$/.test(w));
  // Flesch-Kincaid grade, only for English-looking text with enough sentences to mean something
  const readingGrade = sentences >= 8 && avgSentence <= 40 && latin.length / Math.max(1, words) > 0.8
    ? Math.max(0, Math.round((0.39 * (words / sentences) + 11.8 * (latin.reduce((a, w) => a + syllables(w), 0) / Math.max(1, latin.length)) - 15.59) * 10) / 10)
    : null;

  const modified = metaContent(head, "article:modified_time", "property") || metaContent(head, "article:published_time", "property")
    || /"dateModified"\s*:\s*"([^"]+)"/.exec(noComments)?.[1] || /"datePublished"\s*:\s*"([^"]+)"/.exec(noComments)?.[1] || null;

  const scripts = (noComments.match(/<script\b/gi) || []).length;
  const jsShell = words < 40 && scripts > 0 && /<div\b[^>]*\bid\s*=\s*["'](root|app|__next|__nuxt|svelte)["'][^>]*>\s*<\/div>/i.test(noComments);

  return {
    title, titleCount: titles.length, metaDescription: metaDescription === null ? null : clean(metaDescription), robotsMeta, canonical, lang, viewport, og,
    headings, h1s, h2s, emptyHeadings, skippedHeading, imgCount, imgMissingAlt, imgMissingSize, images, links, mixedContent, structuredData,
    words, sentences, avgSentence, longSentPct, readingGrade, listItems, modified, jsShell, text: text.slice(0, 20_000),
  };
}

/** Disallow rules for one user-agent group (falls back to "*"), as Google reads them: the longest match wins. */
export function robotsRules(robots: string, agent: string): { allow: string[]; disallow: string[]; sitemaps: string[] } {
  const groups: { agents: string[]; allow: string[]; disallow: string[] }[] = [];
  const sitemaps: string[] = [];
  let cur: (typeof groups)[number] | null = null, lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === "sitemap") { if (val) sitemaps.push(val); continue; }
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], allow: [], disallow: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === "disallow" && val) cur.disallow.push(val);
    if (key === "allow" && val) cur.allow.push(val);
  }
  const a = agent.toLowerCase();
  const mine = groups.filter((g) => g.agents.some((x) => x !== "*" && a.includes(x)));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes("*"));
  return { allow: use.flatMap((g) => g.allow), disallow: use.flatMap((g) => g.disallow), sitemaps };
}

function ruleMatch(rule: string, path: string): number {
  const anchored = rule.endsWith("$");
  const re = new RegExp("^" + rule.replace(/\$$/, "").split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""));
  return re.test(path) ? rule.length : -1;
}
export function robotsAllows(rules: { allow: string[]; disallow: string[] }, path: string): boolean {
  let best = -1, allowed = true;
  for (const r of rules.disallow) { const n = ruleMatch(r, path); if (n > best) { best = n; allowed = false; } }
  for (const r of rules.allow) { const n = ruleMatch(r, path); if (n >= best && n >= 0) { best = n; allowed = true; } }
  return allowed;
}

/** URLs and sitemap-index children in a sitemap file, with their lastmod values. */
export function parseSitemap(xml: string): { urls: { loc: string; lastmod: string | null }[]; children: string[] } {
  const urls: { loc: string; lastmod: string | null }[] = [], children: string[] = [];
  for (const m of xml.matchAll(/<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi)) {
    const loc = /<loc>\s*([\s\S]*?)\s*<\/loc>/i.exec(m[1])?.[1];
    if (loc) children.push(decodeEntities(loc.replace(/^<!\[CDATA\[|\]\]>$/g, "")));
  }
  for (const m of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const loc = /<loc>\s*([\s\S]*?)\s*<\/loc>/i.exec(m[1])?.[1];
    if (loc) urls.push({ loc: decodeEntities(loc.replace(/^<!\[CDATA\[|\]\]>$/g, "")), lastmod: /<lastmod>\s*([\s\S]*?)\s*<\/lastmod>/i.exec(m[1])?.[1] ?? null });
  }
  return { urls, children };
}
