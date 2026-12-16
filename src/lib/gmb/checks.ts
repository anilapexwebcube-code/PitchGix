// Every check of the Business Profile audit: what it looks at, why it matters to the client,
// and the steps the team takes to fix it. Pure functions, safe on the client.
// A check is "na" (not measured) when its data is missing: it then counts neither for nor against.
import type { AuditResults, AuditSummary, CheckOutcome, CheckStatus, Pillar, PillarScore, ProfileEntry, Severity } from "./types";

export const PILLARS: { key: Pillar; label: string; weight: number }[] = [
  { key: "profile", label: "Business Profile", weight: 30 },
  { key: "reviews", label: "Reviews", weight: 20 },
  { key: "website", label: "Website", weight: 25 },
  { key: "speed", label: "Speed", weight: 15 },
  { key: "ai", label: "AI search", weight: 10 },
];
export const pillarLabel = (p: Pillar) => PILLARS.find((x) => x.key === p)!.label;
const SEVERITY_POINTS: Record<Severity, number> = { critical: 3, warning: 2, minor: 1 };

export type Ctx = { profile: ProfileEntry; results: AuditResults; keywords: string[]; city: string; website: string };
type Eval = { status: CheckStatus; evidence: string };

export type CheckDef = {
  key: string;
  pillar: Pillar;
  severity: Severity;
  label: string;
  /** for the client: why this matters, in plain words */
  why: string;
  /** for the team: how to fix it */
  steps: string[];
  run: (c: Ctx) => Eval;
};

const na = (evidence = "Not measured"): Eval => ({ status: "na", evidence });
const res = (ok: boolean, evidence: string): Eval => ({ status: ok ? "pass" : "fail", evidence });
const noProfile = (c: Ctx) => c.profile.hasProfile !== "yes";
const profileRead = (c: Ctx) => c.profile.hasProfile === "yes" && c.profile.source !== "none";
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set(["near", "me", "in", "the", "a", "an", "for", "of", "and", "best", "top", "my"]);
const kwWords = (k: string) => norm(k).split(" ").filter((w) => w && !STOP.has(w));
/** true when every meaningful word of the search term is in the text */
export const hasKeyword = (text: string, k: string) => {
  const t = new Set(norm(text).split(" "));
  const ws = kwWords(k);
  return ws.length > 0 && ws.every((w) => t.has(w));
};
const site = (c: Ctx) => (c.results.website?.ok ? c.results.website.data : null);

export const CHECKS: CheckDef[] = [
  // ---------- Business Profile ----------
  {
    key: "profile_exists", pillar: "profile", severity: "critical", label: "Has a Google Business Profile",
    why: "Without a Business Profile the business cannot appear in Google Maps or the map results on Google Search.",
    steps: [
      "Search the business name on Google Maps to make sure no listing exists already (also under an old name or phone number).",
      "Create the profile at business.google.com with the exact business name, the main category, address or service area, phone and website.",
      "Finish verification (video, phone, SMS or postcard: whatever Google offers for this business).",
      "Run a follow-up audit after verification to fill in the rest of the profile.",
    ],
    run: (c) => c.profile.hasProfile === "unknown" ? na("Not checked yet") : res(c.profile.hasProfile === "yes", c.profile.hasProfile === "yes" ? "Profile found" : "No profile found"),
  },
  {
    key: "verified", pillar: "profile", severity: "critical", label: "Profile is verified (claimed by the owner)",
    why: "An unverified profile can be edited by anyone suggesting changes, and the owner cannot reply to reviews or see calls and clicks.",
    steps: [
      "Ask the client to add our Google account as a Manager of the profile (Business Profile > Menu > Business Profile settings > Managers).",
      "If nobody owns the listing, request ownership from the listing on Google Maps (\"Own this business?\").",
      "Complete the verification method Google offers and keep the client informed of any video or postcard step.",
    ],
    run: (c) => noProfile(c) || c.profile.verified === "unknown" ? na() : res(c.profile.verified === "yes", c.profile.verified === "yes" ? "Verified" : "Not verified"),
  },
  {
    key: "categories", pillar: "profile", severity: "warning", label: "Additional categories added",
    why: "Categories tell Google which searches the business is relevant for. Extra categories cover the other services it offers.",
    steps: [
      "List the client's real services and match each to an existing Google category (only categories that truly describe the business).",
      "Keep the main category as the one that best describes the core business.",
      "Add the matching additional categories in Edit profile > Business category.",
    ],
    run: (c) => noProfile(c) || c.profile.additionalCategories == null ? na() : res(c.profile.additionalCategories >= 1, `${c.profile.additionalCategories} additional ${c.profile.additionalCategories === 1 ? "category" : "categories"}`),
  },
  {
    key: "description", pillar: "profile", severity: "warning", label: "Business description of 250+ characters",
    why: "The description is where customers read what the business does, where, and for whom.",
    steps: [
      "Write a factual description: what the business does, the main services, the areas served, and what makes it different.",
      "Use the client's main search terms naturally once; no links, prices or offers (Google rejects them).",
      "Paste it in Edit profile > Description and check it was accepted after review.",
    ],
    run: (c) => !profileRead(c) ? na() : res(c.profile.description.trim().length >= 250, c.profile.description.trim() ? `${c.profile.description.trim().length} characters` : "No description"),
  },
  {
    key: "description_keyword", pillar: "profile", severity: "minor", label: "Description mentions a tracked search term",
    why: "When the description uses the words customers search for, it confirms what the business offers.",
    steps: ["Rewrite one sentence of the description so it names the main service the way customers search for it (no keyword lists)."],
    run: (c) => !profileRead(c) || !c.profile.description.trim() || !c.keywords.length ? na()
      : ((hit) => res(!!hit, hit ? `Mentions "${hit}"` : "None of the tracked search terms appear"))(c.keywords.find((k) => hasKeyword(c.profile.description, k))),
  },
  {
    key: "hours", pillar: "profile", severity: "critical", label: "Opening hours set",
    why: "Google shows whether the business is open now; without hours many customers skip it.",
    steps: ["Confirm the real opening hours with the client.", "Set them in Edit profile > Hours, and add special hours for holidays."],
    run: (c) => noProfile(c) || c.profile.hoursSet === "unknown" ? na() : res(c.profile.hoursSet === "yes", c.profile.hoursSet === "yes" ? "Hours set" : "No hours"),
  },
  {
    key: "phone", pillar: "profile", severity: "warning", label: "Phone number on the profile",
    why: "Calls from the profile are one of the main ways local customers get in touch.",
    steps: ["Add the business phone number (a local number the business answers) in Edit profile > Contact."],
    run: (c) => !profileRead(c) ? na() : res(!!c.profile.phone.trim(), c.profile.phone.trim() || "No phone number"),
  },
  {
    key: "website_link", pillar: "profile", severity: "critical", label: "Website link on the profile",
    why: "The website link sends customers from Google to the business's own site.",
    steps: ["Add the website address in Edit profile > Contact > Website.", "If the client has no website, a simple one-page site is the first step."],
    run: (c) => !profileRead(c) ? na() : res(!!c.profile.websiteLink.trim(), c.profile.websiteLink.trim() || "No website link"),
  },
  {
    key: "utm", pillar: "profile", severity: "minor", label: "Website link has tracking (UTM) tags",
    why: "With tags, visits from the Business Profile show up separately in Google Analytics, so results can be measured.",
    steps: ["Change the profile's website link to end with ?utm_source=google&utm_medium=organic&utm_campaign=gbp (keep the page the same)."],
    run: (c) => !profileRead(c) || !c.profile.websiteLink.trim() ? na() : res(/[?&]utm_source=/i.test(c.profile.websiteLink), /[?&]utm_source=/i.test(c.profile.websiteLink) ? "Tagged" : "Not tagged"),
  },
  {
    key: "photos", pillar: "profile", severity: "warning", label: "At least 10 photos",
    why: "Photos show customers the place, the team and the work before they call or visit.",
    steps: ["Collect real photos from the client: outside (so people find it), inside, team, work done, products.", "Upload them in Add photos; add more every month."],
    run: (c) => noProfile(c) || c.profile.photos == null ? na() : res(c.profile.photos >= 10, `${c.profile.photos} photos`),
  },
  {
    key: "services", pillar: "profile", severity: "warning", label: "Services listed",
    why: "Listed services tell Google and customers exactly what the business offers.",
    steps: ["Add every service the client offers in Edit profile > Services, each with a short factual description."],
    run: (c) => noProfile(c) || c.profile.services == null ? na() : res(c.profile.services >= 1, `${c.profile.services} services`),
  },
  {
    key: "posts", pillar: "profile", severity: "minor", label: "Posted an update in the last 30 days",
    why: "Regular updates show the business is active and give customers a reason to choose it.",
    steps: ["Plan one post a week: offers, recent work, news. Publish from Add update.", "Use a real photo and a call-to-action button in each post."],
    run: (c) => noProfile(c) || c.profile.postsLast30 == null ? na() : res(c.profile.postsLast30 >= 1, `${c.profile.postsLast30} posts in the last 30 days`),
  },
  {
    key: "booking", pillar: "profile", severity: "minor", label: "Booking or appointment link",
    why: "A booking link lets customers book directly from Google.",
    steps: ["If the client takes bookings, add the booking page in Edit profile > Bookings / Appointment links."],
    run: (c) => noProfile(c) || c.profile.bookingLink === "unknown" || c.profile.bookingLink === "na" ? na(c.profile.bookingLink === "na" ? "Not used by this business" : "Not measured")
      : res(c.profile.bookingLink === "yes", c.profile.bookingLink === "yes" ? "Booking link set" : "No booking link"),
  },
  // ---------- Reviews ----------
  {
    key: "rating", pillar: "reviews", severity: "warning", label: "Rating of 4.0 or higher",
    why: "Customers compare star ratings in the map results; a lower rating loses clicks to competitors.",
    steps: ["Reply politely to every negative review and solve the issue where possible.", "Ask happy customers for a review (send the review link after each job)."],
    run: (c) => noProfile(c) || c.profile.rating == null ? na() : res(c.profile.rating >= 4, `★ ${c.profile.rating.toFixed(1)}${c.profile.reviews != null ? ` from ${c.profile.reviews} reviews` : ""}`),
  },
  {
    key: "reviews_fresh", pillar: "reviews", severity: "warning", label: "New review in the last 30 days",
    why: "Recent reviews show the business is active now; customers read the newest ones first.",
    steps: ["Make the review link and QR code for the client.", "Set a routine: send the link by WhatsApp or SMS after every completed job."],
    run: (c) => noProfile(c) || c.profile.reviewsLast30 == null ? na() : res(c.profile.reviewsLast30 >= 1, `${c.profile.reviewsLast30} new reviews in the last 30 days`),
  },
  {
    key: "reviews_replied", pillar: "reviews", severity: "warning", label: "Every review has a reply",
    why: "Replies show customers the business listens, and an answer to a bad review is read by everyone who sees it.",
    steps: ["Reply to every review without a reply, starting with the negative ones.", "Thank the person, mention the service, never share private details."],
    run: (c) => noProfile(c) || c.profile.unrepliedReviews == null ? na() : res(c.profile.unrepliedReviews === 0, c.profile.unrepliedReviews === 0 ? "All reviews answered" : `${c.profile.unrepliedReviews} reviews without a reply`),
  },
  {
    key: "reviews_negative_replied", pillar: "reviews", severity: "critical", label: "Every 1–2 star review has a reply",
    why: "People read the bad reviews first; a calm answer from the owner turns a complaint into proof that the business cares.",
    steps: ["Answer each 1–2 star review listed in the report: apologise, say what was fixed, invite them to call.", "Never argue or share private details; keep it short and polite."],
    run: (c) => {
      const i = c.profile.reviewInsights;
      if (noProfile(c) || !i) return na();
      if (i.negativeUnreplied > 0) return res(false, `${i.negativeUnreplied} reviews of 1–2 stars without a reply${i.complete ? "" : ` (in the ${i.read} newest reviews read)`}`);
      return i.complete ? res(true, `All 1–2 star reviews answered (${i.total} reviews read)`) : na(`None found in the ${i.read} of ${i.total} reviews read`);
    },
  },
  // ---------- Website ----------
  {
    key: "site_reachable", pillar: "website", severity: "critical", label: "Website opens",
    why: "Customers who click the website link must reach a working page.",
    steps: ["Open the site and find the error (hosting, domain renewal, SSL).", "Fix it with the client's developer or host, then run the audit again."],
    run: (c) => !c.website ? na("No website given") : c.results.website ? res(c.results.website.ok, c.results.website.ok ? `Opened (HTTP ${c.results.website.data.status})` : c.results.website.error) : na(),
  },
  {
    key: "https", pillar: "website", severity: "warning", label: "Secure (https) website",
    why: "Browsers mark sites without https as \"Not secure\", which scares customers away.",
    steps: ["Turn on a free SSL certificate at the host (for example Let's Encrypt) and redirect http to https."],
    run: (c) => { const w = site(c); return w ? res(w.https, w.https ? "https" : "http only") : na(); },
  },
  {
    key: "title_keyword", pillar: "website", severity: "warning", label: "Home page title has a tracked search term",
    why: "The page title is the headline in Google results; it should say what the business does.",
    steps: ["Rewrite the home page title as: main service + city + business name, under about 60 characters.", "Ask the developer or edit it in the site's SEO plugin."],
    run: (c) => { const w = site(c); if (!w || !c.keywords.length) return na(); const hit = c.keywords.find((k) => hasKeyword(w.title, k)); return res(!!hit, w.title ? `"${w.title}"${hit ? "" : " (no tracked search term)"}` : "No title"); },
  },
  {
    key: "title_city", pillar: "website", severity: "minor", label: "Home page title names the city",
    why: "Naming the city tells Google and customers where the business works.",
    steps: ["Add the city to the home page title, for example \"Web design in Jaipur | Business name\"."],
    run: (c) => { const w = site(c); if (!w || !c.city.trim()) return na(); const ok = norm(w.title).includes(norm(c.city)); return res(ok, ok ? `Mentions ${c.city}` : `"${c.city}" not in the title`); },
  },
  {
    key: "h1", pillar: "website", severity: "minor", label: "Main heading (H1) on the home page",
    why: "The main heading tells visitors and Google what the page is about.",
    steps: ["Add one clear H1 heading that names the main service and city."],
    run: (c) => { const w = site(c); return w ? res(w.h1.length >= 1, w.h1.length ? `"${w.h1[0]}"${w.h1.length > 1 ? ` (+${w.h1.length - 1} more)` : ""}` : "No H1") : na(); },
  },
  {
    key: "meta_description", pillar: "website", severity: "minor", label: "Meta description set",
    why: "The meta description is often the text shown under the title in Google results.",
    steps: ["Write a 140–160 character summary with the main service, city and a reason to choose the business."],
    run: (c) => { const w = site(c); return w ? res(!!w.metaDescription, w.metaDescription ? `${w.metaDescription.length} characters` : "None") : na(); },
  },
  {
    key: "local_schema", pillar: "website", severity: "warning", label: "LocalBusiness structured data",
    why: "Structured data spells out the business name, address, phone and hours for search engines and AI assistants.",
    steps: [
      "Add LocalBusiness (or the closest type, e.g. ProfessionalService, Dentist) JSON-LD to the home page.",
      "Include name, address, phone, opening hours, geo coordinates, url and sameAs links.",
      "Put it in the page HTML (not added later by JavaScript) and test with Google's Rich Results Test.",
    ],
    run: (c) => { const w = site(c); return w ? res(w.localBusinessSchema, w.localBusinessSchema ? "Found" : w.schemaTypes.length ? `Only ${w.schemaTypes.slice(0, 4).join(", ")}` : "No structured data") : na(); },
  },
  {
    key: "schema_maps_link", pillar: "website", severity: "minor", label: "Structured data links to the Google Maps listing",
    why: "A link from the site's structured data to the Maps listing ties the website and the profile together.",
    steps: ["Add the profile's Google Maps link to sameAs (or hasMap) in the LocalBusiness JSON-LD."],
    run: (c) => { const w = site(c); return w ? res(w.schemaHasMapsLink, w.schemaHasMapsLink ? "Linked" : "No Maps link in structured data") : na(); },
  },
  {
    key: "nap", pillar: "website", severity: "warning", label: "Name, address and phone on the site match the profile",
    why: "The same name, address and phone everywhere help Google trust the business details.",
    steps: ["Put the exact business name, address and phone from the profile in the site footer and contact page, written the same way."],
    run: (c) => {
      const w = site(c);
      if (!w) return na();
      const parts = [["name", w.napName], ["phone", w.napPhone], ["address (postcode)", w.napAddress]] as const;
      const measured = parts.filter(([, v]) => v !== null);
      if (!measured.length) return na("Profile name, phone or postcode not entered");
      const missing = measured.filter(([, v]) => v === false).map(([n]) => n);
      return res(missing.length === 0, missing.length ? `Not found on the home page: ${missing.join(", ")}` : `Found: ${measured.map(([n]) => n).join(", ")}`);
    },
  },
  {
    key: "sitemap", pillar: "website", severity: "minor", label: "XML sitemap found",
    why: "A sitemap lists every page so search engines find them all.",
    steps: ["Turn on the sitemap in the site's SEO plugin (or create sitemap.xml) and add it to robots.txt and Google Search Console."],
    run: (c) => { const w = site(c); return w ? res(w.sitemapUrlCount !== null, w.sitemapUrlCount !== null ? `${w.sitemapUrlCount} pages listed` : "No sitemap found") : na(); },
  },
  {
    key: "keyword_pages", pillar: "website", severity: "warning", label: "A page for every tracked search term",
    why: "A dedicated page for each service gives Google a page to show for that search.",
    steps: ["For each search term without a page, create a service page (address like /web-design-jaipur/) with real content about that service.", "Link it from the home page menu."],
    run: (c) => {
      const w = site(c);
      if (!w || w.sitemapUrlCount === null || !w.keywordPages.length) return na();
      const missing = w.keywordPages.filter((k) => !k.url).map((k) => k.keyword);
      return res(missing.length === 0, missing.length ? `No page for: ${missing.join(", ")}` : "Every search term has a page");
    },
  },
  {
    key: "socials", pillar: "website", severity: "minor", label: "Social profiles linked from the site",
    why: "Linked social profiles help confirm the business is real and active.",
    steps: ["Link the business's real social profiles in the site footer and in sameAs of the structured data."],
    run: (c) => { const w = site(c); return w ? res(w.socials.length > 0, w.socials.length ? w.socials.join(", ") : "None found") : na(); },
  },
  // ---------- Speed (Google PageSpeed Insights, lab test) ----------
  {
    key: "speed_mobile", pillar: "speed", severity: "warning", label: "Mobile performance score 50 or more",
    why: "Most local searches happen on phones; a slow site loses visitors before it loads.",
    steps: ["Open PageSpeed Insights for the site and fix the top opportunities: compress images (WebP), remove unused plugins and scripts, enable caching."],
    run: (c) => { const r = c.results.speed_mobile; if (!r) return na(); if (!r.ok) return na(r.error); const p = r.data.performance; return p == null ? na() : res(p >= 50, `${p}/100 (${band(p)})`); },
  },
  {
    key: "lcp_mobile", pillar: "speed", severity: "warning", label: "Main content loads within 2.5 s on mobile",
    why: "Largest Contentful Paint is when the main content appears; Google's \"good\" limit is 2.5 seconds.",
    steps: ["Make the biggest image or heading at the top load first: resize and compress the hero image, preload it, remove render-blocking scripts."],
    run: (c) => { const r = c.results.speed_mobile; if (!r || !r.ok || r.data.lcpMs == null) return na(); return res(r.data.lcpMs <= 2500, `${(r.data.lcpMs / 1000).toFixed(1)} s`); },
  },
  {
    key: "cls_mobile", pillar: "speed", severity: "minor", label: "Page does not jump while loading (CLS 0.1 or less)",
    why: "When parts of the page move while loading, people tap the wrong thing.",
    steps: ["Give images and embeds a fixed width and height, and avoid inserting banners above the content."],
    run: (c) => { const r = c.results.speed_mobile; if (!r || !r.ok || r.data.cls == null) return na(); return res(r.data.cls <= 0.1, r.data.cls.toFixed(3)); },
  },
  {
    key: "speed_desktop", pillar: "speed", severity: "minor", label: "Desktop performance score 50 or more",
    why: "Many customers research on a laptop before they call.",
    steps: ["Apply the same fixes as for mobile; check the desktop report in PageSpeed Insights."],
    run: (c) => { const r = c.results.speed_desktop; if (!r) return na(); if (!r.ok) return na(r.error); const p = r.data.performance; return p == null ? na() : res(p >= 50, `${p}/100 (${band(p)})`); },
  },
  // ---------- AI search ----------
  {
    key: "ai_access", pillar: "ai", severity: "warning", label: "AI and search crawlers can open the website",
    why: "ChatGPT, Perplexity, Claude and Copilot can only recommend a business whose website they can read.",
    steps: [
      "Check robots.txt for Disallow rules that block these crawlers and remove them.",
      "Check the firewall or CDN (e.g. Cloudflare bot settings) is not blocking them.",
    ],
    run: (c) => {
      const r = c.results.ai;
      if (!r) return na();
      if (!r.ok) return na(r.error);
      const blocked = r.data.crawlers.filter((x) => x.canRead === false).map((x) => x.name);
      return res(blocked.length === 0, blocked.length ? `Cannot read: ${blocked.join(", ")}` : `All ${r.data.crawlers.length} can read the site`);
    },
  },
];

/** Lighthouse's own bands for a 0–100 score. */
export const band = (p: number) => (p >= 90 ? "good" : p >= 50 ? "needs improvement" : "poor");

export const checkDef = (key: string) => CHECKS.find((x) => x.key === key);

export function evaluate(c: Ctx): AuditSummary {
  const checks: CheckOutcome[] = CHECKS.map((d) => {
    let r: Eval;
    try { r = d.run(c); } catch { r = na(); }
    return { key: d.key, pillar: d.pillar, label: d.label, severity: d.severity, status: r.status, evidence: r.evidence };
  });
  const pillars: PillarScore[] = PILLARS.map((p) => {
    const mine = checks.filter((x) => x.pillar === p.key);
    const measured = mine.filter((x) => x.status !== "na");
    const total = measured.reduce((s, x) => s + SEVERITY_POINTS[x.severity], 0);
    const got = measured.filter((x) => x.status === "pass").reduce((s, x) => s + SEVERITY_POINTS[x.severity], 0);
    return { pillar: p.key, score: total ? Math.round((got / total) * 100) : null, measured: measured.length, total: mine.length };
  });
  const scored = pillars.filter((p) => p.score !== null);
  const wsum = scored.reduce((s, p) => s + PILLARS.find((x) => x.key === p.pillar)!.weight, 0);
  const score = wsum ? Math.round(scored.reduce((s, p) => s + p.score! * PILLARS.find((x) => x.key === p.pillar)!.weight, 0) / wsum) : null;
  const all = checks.length, measured = checks.filter((x) => x.status !== "na").length;
  return { score, coverage: all ? Math.round((measured / all) * 100) : 0, pillars, checks };
}

export const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, minor: 2 };

/**
 * Five-star reviews needed until the exact average of the star counts reaches the next 0.1 above
 * the rating shown (no assumption about how Google rounds).
 */
export function reviewsForNextStep(stars: ProfileEntry["stars"]): { current: number; target: number; needed: number } | null {
  if (stars.some((x) => x == null)) return null;
  const counts = stars as number[];
  const n = counts.reduce((s, x) => s + x, 0);
  if (!n) return null;
  const sum = counts.reduce((s, x, i) => s + x * (5 - i), 0);
  const current = sum / n;
  const shown = Math.round(current * 10) / 10;
  if (shown >= 5) return null;
  const target = Math.min(5, shown + 0.1);
  const needed = Math.max(0, Math.ceil((target * n - sum) / (5 - target) - 1e-9));
  return { current, target: Math.round(target * 10) / 10, needed };
}

export const GRADE = (s: number) => (s >= 90 ? "A" : s >= 75 ? "B" : s >= 60 ? "C" : s >= 40 ? "D" : "E");
