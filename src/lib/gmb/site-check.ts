import "server-only";
// The automatic checks of an audit: the client's website, AI crawler access, PageSpeed.
// Everything here is measured live; nothing is estimated.
import { safeGet, normalizeUrl, FetchError, BROWSER_UA } from "./safe-fetch";
import { plainWords } from "./plain-words";
import type { AiData, CrawlerResult, ProfileEntry, SpeedData, WebsiteData } from "./types";

// ---------- HTML helpers (no DOM on the server) ----------
// The page comes from a stranger and can be 3 MB, so tags are found with indexOf in one pass. A regex such as
// /<!--[\s\S]*?-->/g restarts from every "<!--" when the end is missing: 400 KB of those took 50 seconds.

const lowerAscii = (s: string) => s.replace(/[A-Z]+/g, (x) => x.toLowerCase()); // keeps the length, unlike toLowerCase()
const isTagAt = (lower: string, at: number, name: string) => !/\w/.test(lower[at + name.length + 1] ?? "");

/** Replaces everything between `open` and the next `close` (both included) with a space. */
function cut(s: string, open: string, close: string): string {
  let out = "", pos = 0;
  for (let a; (a = s.indexOf(open, pos)) >= 0;) {
    const b = s.indexOf(close, a + open.length);
    if (b < 0) break;
    out += s.slice(pos, a) + " ";
    pos = b + close.length;
  }
  return out + s.slice(pos);
}

/** Every opening tag `<name ...>`. */
function openTags(html: string, name: string): string[] {
  const lower = lowerAscii(html), out: string[] = [];
  let pos = 0;
  for (let a; (a = lower.indexOf("<" + name, pos)) >= 0;) {
    pos = a + name.length + 1;
    if (!isTagAt(lower, a, name)) continue;
    const b = html.indexOf(">", pos);
    if (b < 0) break;
    out.push(html.slice(a, b + 1));
    pos = b + 1;
  }
  return out;
}

/** Every `<name ...>inner</name>`, with where it starts and ends. */
function elements(html: string, name: string): { tag: string; inner: string; start: number; end: number }[] {
  const lower = lowerAscii(html), close = `</${name}>`, out: ReturnType<typeof elements> = [];
  let pos = 0;
  for (let a; (a = lower.indexOf("<" + name, pos)) >= 0;) {
    pos = a + name.length + 1;
    if (!isTagAt(lower, a, name)) continue;
    const b = html.indexOf(">", pos);
    const c = b < 0 ? -1 : lower.indexOf(close, b + 1);
    if (c < 0) break;
    pos = c + close.length;
    out.push({ tag: html.slice(a, b + 1), inner: html.slice(b + 1, c), start: a, end: pos });
  }
  return out;
}

function withoutElements(html: string, name: string): string {
  let out = "", pos = 0;
  for (const e of elements(html, name)) { out += html.slice(pos, e.start) + " "; pos = e.end; }
  return out + html.slice(pos);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
export const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
  .replace(/&([a-z]+|#39);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const safeChar = (n: number) => (Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "");
const clean = (s: string) => decode(cut(s, "<", ">")).replace(/\s+/g, " ").trim();

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : null;
}

/** Visible text: scripts, styles, templates and comments removed. */
export function pageText(html: string): string {
  return clean(["script", "style", "noscript", "template", "svg"].reduce(withoutElements, cut(html, "<!--", "-->")));
}

const LOCAL_TYPES = new Set([
  "localbusiness", "animalshelter", "archiveorganization", "automotivebusiness", "childcare", "dentist", "drycleaningorlaundry",
  "emergencyservice", "employmentagency", "entertainmentbusiness", "financialservice", "foodestablishment", "governmentoffice",
  "healthandbeautybusiness", "homeandconstructionbusiness", "internetcafe", "legalservice", "library", "lodgingbusiness",
  "medicalbusiness", "professionalservice", "radiostation", "realestateagent", "recyclingcenter", "selfstorage", "shoppingcenter",
  "sportsactivitylocation", "store", "televisionstation", "touristinformationcenter", "travelagency",
  // common subtypes of those
  "restaurant", "cafeorcoffeeshop", "bakery", "barorpub", "fastfoodrestaurant", "hotel", "motel", "hostel", "resort",
  "attorney", "notary", "plumber", "electrician", "hvacbusiness", "roofingcontractor", "generalcontractor", "housepainter",
  "locksmith", "movingcompany", "autorepair", "autodealer", "autobodyshop", "autopartsstore", "autowash", "gasstation",
  "beautysalon", "hairsalon", "dayspa", "nailsalon", "tattooparlor", "healthclub", "exercisegym", "physician", "optician",
  "pharmacy", "veterinarycare", "accountingservice", "insuranceagency", "bankorcreditunion", "clothingstore",
  "electronicsstore", "furniturestore", "hardwarestore", "grocerystore", "homegoodsstore", "jewelrystore", "mobilephonestore",
  "computerstore", "bookstore", "florist", "petstore", "sportinggoodsstore", "toystore", "shoestore", "departmentstore",
  "medicalclinic", "diagnosticlab", "physiotherapy", "school", "preschool",
]);

const MAPS_LINK = /(google\.[a-z.]{1,20}\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|g\.page\/|business\.google\.com|[?&]cid=\d)/i;

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function jsonLdNodes(html: string): Record<string, Json>[] {
  const out: Record<string, Json>[] = [];
  for (const el of elements(html, "script")) {
    if (!/^\s*application\/ld\+json/i.test(attr(el.tag, "type") || "")) continue;
    let data: Json;
    try { data = JSON.parse(el.inner.trim()); } catch { continue; }
    const walk = (x: Json) => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (x && typeof x === "object") {
        out.push(x);
        if (Array.isArray(x["@graph"])) x["@graph"].forEach(walk);
      }
    };
    walk(data);
  }
  return out;
}
const asList = (v: Json | undefined): string[] => (Array.isArray(v) ? v : v == null ? [] : [v]).flatMap((x) => (typeof x === "string" ? [x] : []));

const digits = (s: string) => s.replace(/\D/g, "");
const lastTen = (s: string) => digits(s).slice(-10);

/** Words of a search term that a page address would carry ("seo company near me" → seo, company). */
export function keywordWords(k: string): string[] {
  const stop = new Set(["near", "me", "in", "the", "a", "an", "for", "of", "and", "best", "top", "my"]);
  return plainWords(k).split(" ").filter((w) => w && !stop.has(w));
}

// ---------- Sitemap ----------

async function sitemapUrls(origin: URL, robotsTxt: string | null): Promise<string[] | null> {
  const listed = (robotsTxt || "").split(/\r?\n/).map((l) => /^\s*sitemap\s*:\s*(\S+)/i.exec(l)?.[1]).filter((x): x is string => !!x);
  const candidates = listed.length ? listed : [new URL("/sitemap.xml", origin).toString(), new URL("/sitemap_index.xml", origin).toString()];
  const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => decode(m[1]));
  const urls = new Set<string>();
  let found = false;
  const queue = candidates.slice(0, 5);
  let fetched = 0;
  while (queue.length && fetched < 12 && urls.size < 20_000) {
    const next = queue.shift()!;
    fetched++;
    try {
      const r = await safeGet(next, { timeoutMs: 10_000, maxBytes: 8_000_000 });
      if (r.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(r.body)) continue;
      found = true;
      if (/<sitemapindex\b/i.test(r.body)) queue.push(...locs(r.body).slice(0, 10));
      else locs(r.body).forEach((u) => urls.add(u));
    } catch { /* a missing or broken sitemap is reported as "none found" */ }
  }
  return found ? [...urls] : null;
}

// ---------- Website ----------

export async function checkWebsite(website: string, keywords: string[], profile: ProfileEntry, clientName: string): Promise<WebsiteData> {
  const start = normalizeUrl(website);
  const page = await safeGet(start);
  if (page.status >= 400) throw new FetchError(`The website answered with an error (HTTP ${page.status}).`);
  const html = page.body;
  const final = new URL(page.url);

  const title = clean(elements(html, "title")[0]?.inner || "");
  const metaTag = openTags(html, "meta").find((t) => (attr(t, "name") || "").toLowerCase() === "description");
  const metaDescription = metaTag ? (attr(metaTag, "content") || "").trim() : "";
  const h1 = elements(html, "h1").map((e) => clean(e.inner)).filter(Boolean);
  const text = pageText(html);

  const nodes = jsonLdNodes(html);
  const types = [...new Set(nodes.flatMap((n) => asList(n["@type"])))];
  const local = nodes.filter((n) => asList(n["@type"]).some((t) => LOCAL_TYPES.has(t.toLowerCase().replace(/^https?:\/\/schema\.org\//, ""))));
  const sameAs = [...new Set(nodes.flatMap((n) => [...asList(n.sameAs), ...asList(n.hasMap)]))];
  const schemaPhone = local.map((n) => (typeof n.telephone === "string" ? n.telephone : "")).find(Boolean) || "";

  const hrefs = openTags(html, "a").map((tag) => attr(tag, "href") || "").filter(Boolean);
  const telText = hrefs.filter((h) => /^tel:/i.test(h)).join(" ");
  const SOCIAL: [string, RegExp][] = [["Facebook", /facebook\.com\//i], ["Instagram", /instagram\.com\//i], ["LinkedIn", /linkedin\.com\//i],
    ["YouTube", /youtube\.com\//i], ["X (Twitter)", /(twitter|x)\.com\//i], ["Pinterest", /pinterest\.[a-z.]{1,20}\//i]];
  const linkBlob = [...hrefs, ...sameAs].join(" ");
  const socials = SOCIAL.filter(([, re]) => re.test(linkBlob)).map(([n]) => n);

  // Name, address, phone on the page, compared with what is on the profile.
  const name = plainWords(profile.businessName || clientName);
  const napName = name ? plainWords(text).includes(name) : null;
  const phone = lastTen(profile.phone);
  const napPhone = phone.length >= 8 ? digits(text + " " + telText).includes(phone) : null;
  const postcode = /\b(\d{6}|\d{5})\b/.exec(profile.address)?.[1];
  const napAddress = postcode ? text.includes(postcode) : null;

  let robots: string | null = null;
  try {
    const r = await safeGet(new URL("/robots.txt", final), { timeoutMs: 8000, maxBytes: 500_000 });
    if (r.status === 200) robots = r.body;
  } catch { /* none */ }
  const sitemap = await sitemapUrls(final, robots);
  const keywordPages = keywords.map((keyword) => {
    const ws = keywordWords(keyword);
    const url = ws.length && sitemap ? sitemap.find((u) => {
      let path = "";
      try { path = plainWords(decodeURIComponent(new URL(u).pathname)); } catch { return false; }
      const parts = new Set(path.split(" "));
      return ws.every((w) => parts.has(w));
    }) ?? null : null;
    return { keyword, url };
  });

  return {
    requestedUrl: start.toString(), finalUrl: page.url, status: page.status, https: final.protocol === "https:",
    title, metaDescription, h1, words: text ? text.split(" ").length : 0,
    schemaTypes: types.slice(0, 20), localBusinessSchema: local.length > 0, schemaSameAs: sameAs.slice(0, 30),
    schemaHasMapsLink: sameAs.some((s) => MAPS_LINK.test(s)), schemaPhone,
    napName, napPhone, napAddress, socials,
    sitemapUrlCount: sitemap ? sitemap.length : null, keywordPages,
  };
}

// ---------- AI crawlers ----------

const CRAWLERS: { name: string; token: string }[] = [
  { name: "ChatGPT search", token: "OAI-SearchBot" },
  { name: "ChatGPT user visits", token: "ChatGPT-User" },
  { name: "Perplexity", token: "PerplexityBot" },
  { name: "Claude search", token: "Claude-SearchBot" },
  { name: "Bing / Copilot", token: "bingbot" },
  { name: "Google Search", token: "Googlebot" },
];

type RobotsGroup = { agents: string[]; rules: { allow: boolean; path: string }[] };

function parseRobots(txt: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let cur: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (k === "allow" || k === "disallow")) cur.rules.push({ allow: k === "allow", path: v });
    }
  }
  return groups;
}

/** RFC 9309: the group naming the crawler (else "*"); the longest matching rule wins, Allow on a tie. */
function robotsAllows(groups: RobotsGroup[], token: string, path: string): boolean {
  const t = token.toLowerCase();
  const own = groups.filter((g) => g.agents.some((a) => a !== "*" && t.includes(a)));
  const use = own.length ? own : groups.filter((g) => g.agents.includes("*"));
  let best: { allow: boolean; len: number } | null = null;
  for (const r of use.flatMap((g) => g.rules)) {
    if (!r.path) continue;
    const re = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (!re.test(path)) continue;
    const len = r.path.length;
    if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
  }
  return best ? best.allow : true;
}

export async function checkAiAccess(website: string): Promise<AiData> {
  const start = normalizeUrl(website);
  let robots: string | null = null;
  try {
    const r = await safeGet(new URL("/robots.txt", start), { timeoutMs: 8000, maxBytes: 500_000 });
    if (r.status === 200 && !/<html/i.test(r.body.slice(0, 500))) robots = r.body;
  } catch { /* treated as no robots.txt */ }
  const groups = robots ? parseRobots(robots) : [];
  const path = start.pathname || "/";
  const crawlers: CrawlerResult[] = await Promise.all(CRAWLERS.map(async (c) => {
    const userAgent = `Mozilla/5.0 (compatible; ${c.token}/1.0)`;
    const robotsAllowed = robots ? robotsAllows(groups, c.token, path) : true;
    try {
      const r = await safeGet(start, { ua: userAgent, timeoutMs: 12_000, maxBytes: 400_000 });
      const ok = r.status >= 200 && r.status < 300 && r.body.length > 200;
      return { name: c.name, userAgent, robotsAllowed, httpStatus: r.status, canRead: ok && robotsAllowed,
        note: !robotsAllowed ? "Blocked in robots.txt" : ok ? "Page opened" : `Website answered HTTP ${r.status}` };
    } catch (e) {
      return { name: c.name, userAgent, robotsAllowed, httpStatus: null, canRead: false, note: (e as Error).message };
    }
  }));
  return { robotsTxtFound: robots !== null, crawlers };
}

// ---------- PageSpeed Insights (Google, free) ----------

export async function checkSpeed(website: string, strategy: "mobile" | "desktop", apiKey: string): Promise<SpeedData> {
  const u = normalizeUrl(website);
  const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  api.searchParams.set("url", u.toString());
  api.searchParams.set("strategy", strategy);
  for (const c of ["performance", "seo", "best-practices", "accessibility"]) api.searchParams.append("category", c);
  if (apiKey) api.searchParams.set("key", apiKey);
  const res = await fetch(api, { signal: AbortSignal.timeout(55_000), cache: "no-store", headers: { "user-agent": BROWSER_UA } });
  const body = await res.json().catch(() => null) as {
    error?: { message?: string };
    lighthouseResult?: { lighthouseVersion?: string; categories?: Record<string, { score: number | null }>; audits?: Record<string, { numericValue?: number }> };
  } | null;
  if (!res.ok || !body?.lighthouseResult) {
    const msg = body?.error?.message || `PageSpeed answered HTTP ${res.status}`;
    if (res.status === 429) throw new Error(apiKey ? "Google PageSpeed's limit for this API key is used up for now. Try again later." : "Google's shared limit for PageSpeed tests without a key is used up. An admin can add a Google API key in Settings, under Google PageSpeed, so audits get their own limit.");
    throw new Error(msg.length > 200 ? msg.slice(0, 200) + "…" : msg);
  }
  const lr = body.lighthouseResult;
  const cat = (k: string) => { const s = lr.categories?.[k]?.score; return typeof s === "number" ? Math.round(s * 100) : null; };
  const num = (k: string) => { const v = lr.audits?.[k]?.numericValue; return typeof v === "number" ? v : null; };
  return {
    strategy,
    performance: cat("performance"), seo: cat("seo"), bestPractices: cat("best-practices"), accessibility: cat("accessibility"),
    lcpMs: num("largest-contentful-paint"), fcpMs: num("first-contentful-paint"), tbtMs: num("total-blocking-time"),
    cls: num("cumulative-layout-shift"), lighthouseVersion: lr.lighthouseVersion || "",
  };
}
