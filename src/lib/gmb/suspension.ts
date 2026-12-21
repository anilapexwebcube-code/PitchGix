// Google Business Profile suspension check: turns what can be read in public about a listing
// (Google Maps, its website, a sample of reviews) into checks against Google's own rules.
// Pure functions, safe on the client and the server. The facts are gathered in suspension-facts.ts.
//
// Every check says what it is based on (Google's page, or an industry source when Google says
// nothing) and what the public data cannot show. Nothing here claims to know the profile's private
// status in Business Profile Manager: only the owner can see that.

export type Verdict = "pass" | "warn" | "risk" | "info" | "unknown";
export type Area = "status" | "name" | "address" | "category" | "contact" | "reviews" | "hours" | "content" | "duplicates";
export type Basis = { label: string; url: string; kind: "google" | "industry" };

export type CheckResult = {
  key: string;
  area: Area;
  title: string;
  verdict: Verdict;
  /** risk points this check adds to the score */
  points: number;
  /** what the data showed, in plain words */
  found: string;
  /** the rule, in plain words */
  rule: string;
  /** what to do (empty when nothing is needed) */
  fix: string[];
  basis: Basis[];
  /** what the public data can't show for this check */
  limits: string;
};

export type ListingFacts = {
  placeId: string;
  cid: string;
  name: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  website: string;
  mapsUrl: string;
  categories: string[];
  rating: number | null;
  reviews: number | null;
  hours: { day: string; text: string; minutes: number | null }[];
  description: string;
  lat: number | null;
  lng: number | null;
  photo: string;
  /** Google shows "Claim this business" on it (no verified owner); null = not read */
  claimable: boolean | null;
  closed: "" | "permanently" | "temporarily";
  /** a notice about removed reviews or paused reviews found on the listing, if any */
  reviewNotice: string;
};

export type Neighbour = {
  placeId: string;
  name: string;
  address: string;
  phone: string;
  website: string;
  category: string;
  lat: number | null;
  lng: number | null;
};

export type WebsiteFacts = {
  requested: string;
  finalUrl: string;
  status: number;
  /** why it couldn't be read ("" when it was) */
  error: string;
  title: string;
  siteName: string;
  /** visible text, trimmed */
  text: string;
  /** digits of every tel: link */
  tel: string[];
};

export type ReviewSample = { stars: number | null; text: string; ageDays: number | null };
export type ReviewFacts = {
  source: "extension" | "api";
  /** newest first (the extension); Google's API picks five "most relevant" ones */
  sortedNewest: boolean;
  items: ReviewSample[];
};

export type Facts = {
  placeId: string;
  /** found: Google Maps knows this listing; missing: it doesn't (any more); unavailable: couldn't ask */
  lookup: "found" | "missing" | "unavailable";
  /** from Google's Places API when a key is set; "unknown" otherwise */
  apiStatus: "open" | "temporarily_closed" | "permanently_closed" | "unknown";
  placeIdChanged: boolean;
  /** name and address from the lookup, when the full listing couldn't be read */
  basic: { name: string; address: string; category: string };
  listing: ListingFacts | null;
  /** the listing came back when Google Maps was searched for its own name and address; null = not asked */
  inSearch: boolean | null;
  neighbours: Neighbour[];
  website: WebsiteFacts | null;
  reviews: ReviewFacts | null;
  checkedAt: string;
};

export type Level = "low" | "moderate" | "high" | "severe";
export type State = "live" | "missing" | "closed" | "hidden" | "unclaimed" | "restricted" | "unknown";

export type RecoveryStep = { title: string; text: string; url?: string };
export type Recovery = {
  /** the listing looks removed or restricted: the appeal steps come first */
  urgent: boolean;
  fixFirst: string[];
  evidence: string[];
  steps: RecoveryStep[];
  dont: string[];
};

export type SuspensionReport = {
  version: 1;
  checkedAt: string;
  placeId: string;
  business: { name: string; address: string; category: string; mapsUrl: string; photo: string; rating: number | null; reviews: number | null; website: string; phone: string };
  state: State;
  score: number;
  level: Level;
  headline: string;
  summary: string;
  checks: CheckResult[];
  counts: Record<Verdict, number>;
  recovery: Recovery;
  sources: { website: boolean; reviews: ReviewFacts["source"] | null; reviewsRead: number; neighbours: number };
};

// ---------- Sources ----------

const G = (label: string, url: string): Basis => ({ label, url, kind: "google" });
const I = (label: string, url: string): Basis => ({ label, url, kind: "industry" });

export const SOURCES = {
  guidelines: G("Guidelines for representing your business on Google", "https://support.google.com/business/answer/3038177"),
  identity: G("Business Profile policies: suspensions and identity changes", "https://support.google.com/business/answer/13762416"),
  sab: G("Service-area businesses", "https://support.google.com/business/answer/9157481"),
  edits: G("Suggested edits to your profile", "https://support.google.com/business/answer/3480441"),
  verification: G("Verify your business on Google", "https://support.google.com/business/answer/7107242"),
  video: G("Video verification", "https://support.google.com/business/answer/14271705"),
  content: G("Maps user-contributed content policy (fake engagement, restricted content)", "https://support.google.com/contributionpolicy/answer/7400114"),
  restrictions: G("Business Profile restrictions for fake engagement", "https://support.google.com/business/answer/14114287"),
  alerts: G("Consumer alerts about fake reviews", "https://support.google.com/contributionpolicy/answer/15178562"),
  fix: G("Fix suspended or disabled profiles", "https://support.google.com/business/answer/4569145"),
  appeal: G("Appeal Business Profile restrictions", "https://support.google.com/business/answer/13597551"),
  gemini2025: G("Google blog: how AI fights fake profiles and reviews (Apr 2025)", "https://blog.google/products/maps/google-business-profiles-ai-fake-reviews/"),
  gemini2026: G("Google blog: new ways we protect businesses on Maps (Apr 2026)", "https://blog.google/products-and-platforms/products/maps/new-ways-were-protecting-businesses-on-maps/"),
  softHard: I("Whitespark: unverified vs disabled vs suspended profiles", "https://whitespark.ca/blog/unverified-vs-disabled-vs-suspended-gbps-whats-the-difference/"),
  reviewPatterns: I("Search Engine Roundtable: review policy adds unusual volumes or patterns (Feb 2026)", "https://www.seroundtable.com/google-business-profile-review-policies-updated-40962.html"),
} as const;

// ---------- Text helpers ----------

/** Lower-case words, accents and punctuation removed. */
export const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const words = (s: string) => plain(s).split(" ").filter(Boolean);
const digits = (s: string) => s.replace(/\D/g, "");
const last10 = (s: string) => digits(s).slice(-10);
const STOP = new Set(["the", "and", "of", "a", "an", "in", "at", "by", "for", "to", "on", "pvt", "ltd", "llc", "inc", "co", "private", "limited", "company", "&"]);

function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}
/** "shop.example.co.uk" → "example.co.uk", good enough to tell one site from another. */
function siteOf(host: string): string {
  const parts = host.split(".");
  const two = parts.length > 2 && /^(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(parts.slice(-2).join("."));
  return parts.slice(two ? -3 : -2).join(".");
}

function distanceM(a: { lat: number | null; lng: number | null }, b: { lat: number | null; lng: number | null }): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The brand part of a name: what comes before a " | ", " - ", ":" or "," tagline. */
export function brandPart(name: string): string {
  return name.split(/\s[|•·–—-]\s|\s?\|\s?|:\s|,\s/)[0].trim() || name.trim();
}

/** The business name a website uses: its og:site_name, or the first part of its title, whichever says more. */
export function websiteBrand(w: Pick<WebsiteFacts, "siteName" | "title" | "error">): string {
  if (w.error) return "";
  const fromTitle = brandPart(w.title);
  const site = w.siteName.trim();
  if (!site) return fromTitle;
  if (!fromTitle) return site;
  return plain(fromTitle).includes(plain(site)) ? fromTitle : site;
}

function nameSimilarity(a: string, b: string): number {
  const A = new Set(words(brandPart(a)).filter((w) => !STOP.has(w)));
  const B = new Set(words(brandPart(b)).filter((w) => !STOP.has(w)));
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size);
}

const quote = (s: string, max = 80) => `“${s.length > max ? `${s.slice(0, max - 1)}…` : s}”`;

// ---------- Business types ----------

/** Businesses that usually serve customers at their place, not at their own address. */
const SERVICE_AREA_TYPES = /\b(plumb\w*|locksmith|electrician|hvac|air condition\w*|ac repair|heating|pest control|cleaning|cleaners|carpet|movers?|packers|moving|towing|tow truck|garage door|appliance repair|roofing|roofer|painter|painting contractor|handyman|landscap\w*|lawn care|gardener|water damage|restoration|junk removal|tree service|pool clean\w*|mobile mechanic|carpenter|contractor|waterproofing|interior designer|home inspector|window clean\w*|chimney|septic|sewer|drain\w*|gutter|fencing|solar)\b/i;

/** Categories with heavy spam: Google removes thousands of fake ones (e.g. locksmiths) and checks edits harder. */
const HIGH_SCRUTINY = /\b(locksmith|garage door|plumb\w*|electrician|hvac|air condition\w*|ac repair|pest control|water damage|restoration|movers?|packers|moving company|towing|tow truck|appliance repair|roofing|carpet clean\w*|personal injury|bail bond\w*|rehab\w*|addiction|drug treatment|loan|money lender|payday|immigration|visa consult\w*|escort|massage)\b/i;

/** Allowed but restricted content (age limits, licences, storefront needed). */
const RESTRICTED = /\b(cannabis|marijuana|weed|cbd|dispensary|vape|vaping|e-?cigarette|tobacco|hookah|gun shop|firearms?|ammunition|weapons?|casino|gambling|betting|lottery|liquor|wine shop|alcohol|pharmacy|chemist|online pharmacy|adult|sex shop|escort)\b/i;

/** Places that really are open round the clock. */
const OPEN_ALL_DAY = /\b(hotel|motel|hostel|resort|lodg\w*|hospital|emergency|urgent care|atm|petrol|gas station|fuel|filling station|police|fire station|ambulance|airport|car rental|parking|convenience store|pharmacy|chemist|veterinar\w*|towing|locksmith|security|laundromat|gym|fitness|call cent\w*|bus station|railway|taxi|cab)\b/i;

const MARKETING = /\b(best|top|top rated|no\.?\s?1|number one|cheap\w*|affordable|discount\w*|offers?|sale|free|lowest|24\s?[x/*]\s?7|24 hours?|open now|near me|certified|award[- ]winning|trusted|leading|expert|guaranteed|#1)\b|#1/i;

// ---------- Small parts ----------

type Draft = Omit<CheckResult, "points"> & { weight: number };

/** Points: a risk adds its full weight, a warning a bit under half. */
function finish(d: Draft): CheckResult {
  const { weight, ...rest } = d;
  const points = d.verdict === "risk" ? weight : d.verdict === "warn" ? Math.round(weight * 0.45) : 0;
  return { ...rest, points };
}

function check(key: string, area: Area, title: string, weight: number, basis: Basis[], limits: string, rule: string) {
  return (verdict: Verdict, found: string, fix: string[] = []): Draft => ({ key, area, title, weight, basis, limits, rule, verdict, found, fix });
}

// ---------- Status ----------

function statusChecks(f: Facts): Draft[] {
  const out: Draft[] = [];
  const L = f.listing;

  const live = check("on_maps", "status", "Listing is on Google Maps", 100, [SOURCES.fix, SOURCES.softHard],
    "Google only says “suspended or disabled”. A listing that is gone from Maps may also have been merged, marked closed and removed, or deleted by its owner.",
    "A hard-suspended (removed) profile disappears from Google Search and Maps. A soft-suspended (disabled) one stays visible but its owner can’t manage it.");
  if (f.lookup === "missing") {
    out.push(live("risk", "Google Maps can’t open a listing with this Place ID. That is what a removed (hard-suspended) profile looks like from outside, though an old or mistyped Place ID looks the same.", [
      "Sign in to Business Profile (search the business name on Google while signed in) and read the status message there.",
      "If it says suspended or removed, follow the appeal steps below. Don’t create a new profile.",
    ]));
  } else if (f.lookup === "unavailable") {
    out.push(live("unknown", "Google Maps couldn’t be reached to confirm the listing. Try again in a few minutes."));
  } else {
    out.push(live("pass", `Google Maps opens the listing${f.placeIdChanged ? ", under a new Place ID (it was moved or merged)" : ""}.`));
  }

  const search = check("in_search", "status", "Shows up when its own name is searched", 30, [SOURCES.softHard, SOURCES.guidelines],
    "Maps search changes by place and time, so one miss is a hint, not proof. A listing that is filtered or under review can also drop out for a while.",
    "A healthy listing comes up when people search its exact name and area. A listing that opens by its link but never shows in search may be filtered or limited.");
  if (f.lookup !== "found") out.push(search("unknown", "Not checked: the listing itself couldn’t be read."));
  else if (f.inSearch == null) out.push(search("unknown", "Google Maps didn’t answer the search. Try again later."));
  else if (f.inSearch) out.push(search("pass", "It came back when Google Maps was searched for its name and address."));
  else out.push(search("warn", "The listing opens by its link, but a Google Maps search for its own name and address didn’t return it.", [
    "Search the name on Google Maps from a phone near the business. If it is still missing, check Business Profile for a status message.",
    "Fix any name, address or category problems below: they are the usual reason a listing gets filtered.",
  ]));

  const owner = check("owner", "status", "A verified owner manages it", 12, [SOURCES.verification, SOURCES.softHard],
    "Public data only shows whether Google offers “Claim this business”. It can’t show who owns it, or why the owner lost access.",
    "A profile needs a verified owner to be managed. A profile that was verified before and now shows “Claim this business” has often been disabled (a soft suspension) or lost its verification.");
  if (!L || L.claimable == null) out.push(owner("unknown", "Not checked: Google Maps didn’t share this part of the listing."));
  else if (L.claimable) out.push(owner("warn", "Google shows “Claim this business” on the listing, so no verified owner manages it now.", [
    "If you verified this profile before, sign in to Business Profile: it may say the profile is disabled or needs to be verified again.",
    "If it was never claimed, claim and verify it, then fix the issues below before you edit anything else.",
  ]));
  else out.push(owner("pass", "Google doesn’t offer “Claim this business”, so a verified owner manages it."));

  const closed = check("open", "status", "Not marked closed", 14, [SOURCES.guidelines, SOURCES.edits],
    "Anyone can suggest that a business has closed. Since September 2026 Google may publish a suggested edit if the owner doesn’t answer within 4 days.",
    "Only mark a business permanently closed when it has closed. Seasonal businesses should use “temporarily closed” in the off-season.");
  const perm = L?.closed === "permanently" || f.apiStatus === "permanently_closed";
  const temp = L?.closed === "temporarily" || f.apiStatus === "temporarily_closed";
  if (f.lookup !== "found") out.push(closed("unknown", "Not checked: the listing itself couldn’t be read."));
  else if (perm) out.push(closed("risk", "Google shows the business as permanently closed.", [
    "If the business is open, sign in to Business Profile and reopen it, then check for suggested edits you didn’t make.",
  ]));
  else if (temp) out.push(closed("info", "Google shows the business as temporarily closed.", ["Reopen it in Business Profile when you are open again."]));
  else out.push(closed("pass", "Not marked closed."));

  const restricted = check("review_restriction", "status", "No review warning on the profile", 40, [SOURCES.restrictions, SOURCES.alerts, SOURCES.gemini2026],
    "Only the notice text Google sends with the listing is read. The owner gets the full details by email.",
    "When Google finds fake reviews it can block new reviews for a while, remove existing ones, and show shoppers a warning. Repeat violations get longer restrictions.");
  if (!L) out.push(restricted("unknown", "Not checked: the listing itself couldn’t be read."));
  else if (L.reviewNotice) out.push(restricted("risk", `Google shows a notice on the listing: ${quote(L.reviewNotice, 160)}.`, [
    "Stop every review campaign, gift or discount linked to reviews, and any review gating.",
    "Read the email Google sent to the owner. If you think it is a mistake, appeal the restriction in the Appeals tool.",
  ]));
  else out.push(restricted("pass", "No warning about fake reviews or paused reviews was found on the listing."));
  return out;
}

// ---------- Name ----------

function nameCheck(f: Facts): Draft {
  const c = check("name", "name", "Business name has no extra keywords", 26, [SOURCES.guidelines, SOURCES.identity],
    "The public data can’t show the name on your signage or your registration. A word that looks extra is fine if it is truly part of the real-world name.",
    "The name must be the real-world name on signage and stationery. Taglines, locations, services, hours, phone numbers and web addresses aren’t allowed in it.");
  const name = f.listing?.name || f.basic.name;
  if (!name) return c("unknown", "Not checked: the listing’s name couldn’t be read.");

  const brandOnSite = f.website && !f.website.error ? plain(`${f.website.siteName} ${brandPart(f.website.title)}`) : "";
  const onSite = (w: string) => Boolean(brandOnSite) && ` ${brandOnSite} `.includes(` ${w} `);
  const strong: string[] = [];
  const weak: string[] = [];

  const marketing = name.match(MARKETING)?.[0];
  if (marketing && !onSite(plain(marketing))) strong.push(`a sales word (${quote(marketing)})`);
  if (/\d[\d\s().+-]{7,}\d/.test(name)) strong.push("a phone number");
  if (/https?:\/\/|www\.|\.(com|in|net|org|co)\b/i.test(name)) strong.push("a web address");

  const tagline = name !== brandPart(name);
  const placeWords = new Set(words(`${f.listing?.city ?? ""} ${(f.listing?.address || f.basic.address).split(",").slice(-4, -1).join(" ")}`)
    .filter((w) => w.length > 3 && !/^\d+$/.test(w)));
  const nameWords = words(name);
  const places = nameWords.filter((w) => placeWords.has(w) && !onSite(w));
  if (tagline) weak.push(`a tagline after ${quote(brandPart(name), 40)}`);
  if (places.length) weak.push(`place names (${places.slice(0, 3).join(", ")})`);
  const catWords = new Set((f.listing?.categories ?? [f.basic.category]).flatMap(words).filter((w) => w.length > 3 && !STOP.has(w)));
  const services = nameWords.filter((w) => catWords.has(w) && !onSite(w));
  if (services.length && (tagline || places.length)) weak.push(`service words (${[...new Set(services)].slice(0, 3).join(", ")})`);
  const letters = name.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 8 && letters === letters.toUpperCase() && !(f.website && f.website.title.includes(name))) weak.push("all capital letters");
  if (/[™®]/.test(name)) weak.push("a ™ or ® sign");
  if (name.length > 55) weak.push(`a long name (${name.length} characters)`);

  const found = strong.length || weak.length
    ? `${quote(name)} has ${[...strong, ...weak].join(", ")}.${brandOnSite ? "" : " The website’s own name couldn’t be read to compare."}`
    : `${quote(name)} reads like a plain business name.`;
  const siteBrand = f.website ? websiteBrand(f.website) : "";
  const fix = [`Change the name to exactly what is on your signage${siteBrand ? ` (your website calls you ${quote(siteBrand, 50)})` : ""}.`,
    "Put services in categories, the area in service areas, and offers in posts, not in the name.",
    "Change the name once, then wait: Google reviews name edits, and many edits in a row look suspicious."];
  if (strong.length || weak.length >= 3) return c("risk", found, fix);
  if (weak.length) return c("warn", found, fix);
  return c("pass", found);
}

// ---------- Address ----------

const PO_BOX = /\b(p\.?\s?o\.?\s?box|post office box|postbox|pmb\b|private mail ?box|gpo box|locked bag)\b/i;
const VIRTUAL = /\b(virtual office|regus|wework|spaces\b|servcorp|davinci|opus virtual|iwg|awfis|91 ?springboard|innov8|cowrks|smartworks|instaspaces|the executive centre|ups store|mail boxes etc|postnet|incuspaze|indiqube|bhive|co-?working|coworking|business cent(re|er)|shared office)\b/i;

function looksHidden(address: string): boolean {
  return Boolean(address) && !/\d/.test(address) && address.split(",").length <= 3;
}

function addressChecks(f: Facts): Draft[] {
  const address = f.listing?.address || f.basic.address;
  const cats = (f.listing?.categories ?? [f.basic.category]).join(", ");
  const out: Draft[] = [];

  const kind = check("address_kind", "address", "Address is a real place customers can visit", 30, [SOURCES.guidelines, SOURCES.identity],
    "Only the address text is read. It can’t show whether there is signage or staff at the address, which is what Google checks.",
    "PO boxes and mailboxes aren’t allowed, and virtual offices aren’t eligible. A co-working space qualifies only with permanent signage, staff there in business hours, and customers received.");
  if (!address) out.push(kind("unknown", "No address was shown on the listing."));
  else if (looksHidden(address)) out.push(kind("pass", `The street address is hidden (only ${quote(address, 60)} shows), which is right for a business that serves customers at their place.`));
  else if (PO_BOX.test(address)) out.push(kind("risk", `The address looks like a PO box or mailbox: ${quote(address, 120)}.`, [
    "Use the address where you meet customers, or hide the address and set service areas instead.",
  ]));
  else if (VIRTUAL.test(address)) out.push(kind("warn", `The address mentions a co-working or virtual office provider: ${quote(address, 120)}.`, [
    "Keep it only if you have your own permanent signage there, staff during your hours, and customers visit you.",
    "If not, hide the address and list service areas. Google suspends profiles on virtual offices.",
  ]));
  else out.push(kind("pass", "The address looks like a normal street address (no PO box or virtual office signs in it)."));

  const sab = check("service_area", "address", "Address setting fits the type of business", 12, [SOURCES.sab, SOURCES.guidelines],
    "The public data can’t show your service areas, or whether customers come to you.",
    "Show your address only if customers come to you there. If you go to customers, hide the address and list up to 20 service areas.");
  const isSab = SERVICE_AREA_TYPES.test(cats);
  if (!address || !cats) out.push(sab("unknown", "Not checked: the address or the categories couldn’t be read."));
  else if (isSab && !looksHidden(address)) out.push(sab("warn", `${quote(cats, 60)} usually works at the customer’s place, yet the street address is shown.`, [
    "If customers don’t visit you at this address, hide it in Business Profile and add service areas.",
    "If they do, keep it and make sure there is permanent signage with your name.",
  ]));
  else out.push(sab("pass", isSab ? "A service-area business with its street address hidden." : "A business customers visit, with its address shown."));
  return out;
}

// ---------- Category ----------

function categoryChecks(f: Facts): Draft[] {
  const cats = f.listing?.categories?.length ? f.listing.categories : f.basic.category ? [f.basic.category] : [];
  const blob = `${cats.join(" ")} ${f.listing?.name || f.basic.name}`;
  const out: Draft[] = [];

  const scrutiny = check("category_scrutiny", "category", "Category isn’t a high-spam type", 14, [SOURCES.gemini2025, SOURCES.gemini2026, SOURCES.video, SOURCES.content],
    "This is about the type of business, not about anything wrong with this listing.",
    "Google watches spam-heavy trades (locksmiths, garage doors, plumbers, movers…) and businesses with legal limits (alcohol, tobacco, guns, gambling, medicine) more closely. Edits are checked by AI before they go live, and video verification may be asked for.");
  const hot = blob.match(HIGH_SCRUTINY)?.[0];
  const limited = blob.match(RESTRICTED)?.[0];
  if (!cats.length) out.push(scrutiny("unknown", "The categories couldn’t be read."));
  else if (limited) out.push(scrutiny("warn", `${quote(limited)} is a restricted type of business on Google.`, [
    "Keep a storefront address with signage: age-restricted businesses can’t be service-area only.",
    "Keep licences ready: Google may ask for them in verification or an appeal.",
  ]));
  else if (hot) out.push(scrutiny("warn", `${quote(hot)} is one of the trades Google checks hardest for fake listings.`, [
    "Keep your name, address, phone and website identical everywhere.",
    "Have proof ready before you edit: signage, a branded vehicle or tools, and a licence or invoice in the business name.",
  ]));
  else out.push(scrutiny("pass", `${quote(cats[0])} isn’t one of the spam-heavy or restricted types.`));

  const fit = check("category_fit", "category", "Main category matches the business", 12, [SOURCES.guidelines, SOURCES.identity],
    "Only the home page is read; a category that matches an inner page may be marked as unclear.",
    "Categories describe what the business is, not what it has or keywords it wants to rank for. Use as few as you need. A big change of category can look like a new business taking over a profile.");
  const site = f.website && !f.website.error ? plain(`${f.website.title} ${f.website.siteName} ${f.website.text}`) : "";
  if (!cats.length) out.push(fit("unknown", "The categories couldn’t be read."));
  else if (!site) out.push(fit(cats.length > 10 ? "warn" : "unknown", cats.length > 10
    ? `${cats.length} categories is over Google’s limit of one main and nine more.`
    : "No website could be read to compare the categories with.", cats.length > 10 ? ["Keep only the categories that describe what the business is."] : []));
  else {
    const main = words(cats[0]).filter((w) => w.length > 3 && !["shop", "store", "service", "services", "center", "centre", "company", "agency"].includes(w));
    const stem = (w: string) => w.replace(/(ing|ers|er|s)$/, "");
    const hit = main.length === 0 || main.some((w) => site.includes(stem(w)));
    const extra = cats.length > 10;
    if (!hit) out.push(fit("warn", `The website’s home page doesn’t mention ${quote(cats[0])}.`, [
      "Pick the main category that best says what the business is, and say it on the website too.",
      "If the category is right, add a line about it to the home page so Google can confirm it.",
    ]));
    else if (extra) out.push(fit("warn", `${cats.length} categories is over Google’s limit of one main and nine more.`, ["Keep only the categories that describe what the business is."]));
    else out.push(fit("pass", `The website talks about ${quote(cats[0])}${cats.length > 1 ? `, and there are ${cats.length - 1} more categories` : ""}.`));
  }
  return out;
}

// ---------- Contact ----------

const DIRECTORY = /(^|\.)(facebook\.com|fb\.com|instagram\.com|linktr\.ee|bit\.ly|tinyurl\.com|wa\.me|whatsapp\.com|justdial\.com|sulekha\.com|indiamart\.com|tradeindia\.com|yelp\.[a-z.]+|youtube\.com|x\.com|twitter\.com|linkedin\.com|t\.me|business\.site|g\.page|goo\.gl|maps\.app\.goo\.gl)$/i;

/** Number kinds by country, from the local form ("1800 …") or the international one ("+91 1800 …"). */
const NUMBER_KINDS: { countries: string[]; code: string; re: RegExp; kind: string; premium?: boolean }[] = [
  { countries: ["IN"], code: "91", re: /^(1800|1860)/, kind: "an Indian toll-free number" },
  { countries: ["US", "CA"], code: "1", re: /^1?8(00|33|44|55|66|77|88)/, kind: "a North American toll-free number" },
  { countries: ["US", "CA"], code: "1", re: /^1?900/, kind: "a premium-rate number", premium: true },
  { countries: ["GB"], code: "44", re: /^0?80[08]/, kind: "a UK free-phone number" },
  { countries: ["GB"], code: "44", re: /^0?9/, kind: "a premium-rate number", premium: true },
  { countries: ["AU"], code: "61", re: /^(1300|1800)/, kind: "an Australian 1300/1800 number" },
  { countries: ["AU"], code: "61", re: /^19/, kind: "a premium-rate number", premium: true },
];

/** What kind of number this is, judged only by the rules of the listing's own country (or the number's +code). */
export function numberKind(phone: string, country: string): { kind: string; premium: boolean } | null {
  const compact = phone.replace(/[^\d+]/g, "");
  for (const k of NUMBER_KINDS) {
    let local: string;
    if (compact.startsWith("+")) {
      if (!compact.startsWith(`+${k.code}`)) continue;
      local = compact.slice(k.code.length + 1);
    } else {
      if (!k.countries.includes(country.toUpperCase())) continue;
      local = compact;
    }
    if (k.re.test(local)) return { kind: k.kind, premium: Boolean(k.premium) };
  }
  return null;
}
const COUNTRY_CODE: Record<string, string> = { IN: "91", US: "1", CA: "1", GB: "44", AU: "61", AE: "971", SG: "65", NZ: "64", ZA: "27", DE: "49", FR: "33", IE: "353", MY: "60", PK: "92", BD: "880", NP: "977", LK: "94", SA: "966", QA: "974" };

function contactChecks(f: Facts): Draft[] {
  const L = f.listing;
  const out: Draft[] = [];
  const web = check("website", "contact", "Website link goes to the business’s own site", 18, [SOURCES.guidelines],
    "Only the home page is opened, once, from our server. A site that blocks servers can look broken here and work in a browser.",
    "The website should be the business’s own and represent this location. Links that redirect elsewhere, including to social media pages, aren’t allowed.");
  if (!L) out.push(web("unknown", "Not checked: the listing itself couldn’t be read."));
  else if (!L.website) out.push(web("info", "The profile has no website. That’s allowed, but a site with the same name, address and phone helps Google confirm the business."));
  else {
    const host = hostOf(L.website);
    const w = f.website;
    if (DIRECTORY.test(host)) out.push(web("warn", `The website link points to ${host}, a social, directory or short-link page, not a site of the business’s own.`, [
      "Link your own website. If you have none, leave the field empty rather than linking a directory.",
    ]));
    else if (!w) out.push(web("unknown", `The website (${host}) wasn’t opened.`));
    else if (w.error) out.push(web("warn", `The website (${host}) didn’t open: ${w.error}`, ["Make sure the site works, or remove the link until it does."]));
    else if (w.status >= 400) out.push(web("warn", `The website (${host}) answered with an error (HTTP ${w.status}).`, ["Fix the page, or link a page that works."]));
    else {
      const finalHost = hostOf(w.finalUrl);
      if (finalHost && siteOf(finalHost) !== siteOf(host)) out.push(web("warn", `The link to ${host} redirects to another site, ${finalHost}.`, [
        "Link the final address directly, and make sure it is the business’s own site.",
      ]));
      else out.push(web("pass", `The website (${host}) opens and is the site the profile links to.`));
    }
  }

  const nap = check("nap", "contact", "Name, phone and address match the website", 16, [SOURCES.guidelines, SOURCES.edits],
    "Only the home page text is read; details shown as images, or only on the contact page, aren’t seen.",
    "Your website and profile should show the same name, phone and address. Google uses the website to check the profile, and since 2026 it may accept other people’s edits when your website supports them.");
  const w = f.website;
  if (!L || !w || w.error || w.status >= 400) out.push(nap("unknown", L && !L.website ? "No website to compare with." : "The website couldn’t be read to compare."));
  else {
    const text = plain(`${w.title} ${w.siteName} ${w.text}`);
    const brand = words(brandPart(L.name)).filter((x) => !STOP.has(x));
    const nameOk = brand.length > 0 && brand.filter((x) => text.includes(x)).length >= Math.ceil(brand.length * 0.6);
    const phone = last10(L.phone);
    const pageDigits = `${digits(w.text)} ${w.tel.join(" ")}`;
    const phoneOk = phone.length >= 8 ? pageDigits.includes(phone) || w.tel.some((t) => t.endsWith(phone)) : null;
    const pin = L.address.match(/\b\d{5,6}\b/)?.[0];
    const street = words(L.address.split(",")[0]).filter((x) => x.length > 3 && !/^\d+$/.test(x));
    const addressOk = looksHidden(L.address) ? null : pin ? w.text.includes(pin) : street.length ? street.some((x) => text.includes(x)) : null;
    const parts = [`name ${nameOk ? "found" : "not found"}`, phoneOk == null ? "no phone to compare" : `phone ${phoneOk ? "found" : "not found"}`,
      addressOk == null ? "address not compared" : `address ${addressOk ? "found" : "not found"}`];
    const misses = [!nameOk, phoneOk === false, addressOk === false].filter(Boolean).length;
    const fix = ["Show the same business name, phone number and address on the home page or footer, as text.",
      "If the profile is wrong, fix the profile instead, in one edit."];
    if (misses >= 2) out.push(nap("warn", `On the website: ${parts.join(", ")}.`, fix));
    else if (misses === 1) out.push(nap("info", `On the website: ${parts.join(", ")}.`, fix));
    else out.push(nap("pass", `On the website: ${parts.join(", ")}.`));
  }

  const ph = check("phone", "contact", "Phone is a local number for this business", 10, [SOURCES.guidelines],
    "The type of number is judged from its first digits only. The public data can’t show who answers it.",
    "Use a phone number that reaches this business directly, a local number where possible, not a central call centre or a premium-rate line.");
  if (!L) out.push(ph("unknown", "Not checked: the listing itself couldn’t be read."));
  else if (!L.phone) out.push(ph("info", "The profile shows no phone number. That’s allowed, but customers and Google use it to reach and check the business."));
  else {
    const compact = L.phone.replace(/[^\d+]/g, "");
    const found = numberKind(L.phone, L.country || "");
    const cc = COUNTRY_CODE[(L.country || "").toUpperCase()];
    const foreign = cc && compact.startsWith("+") && !compact.startsWith(`+${cc}`);
    if (found?.premium) out.push(ph("risk", `${L.phone} looks like ${found.kind}.`, ["Use the business’s own local number."]));
    else if (foreign) out.push(ph("warn", `${L.phone} has a different country code from the listing (${L.country}).`, ["Use a number in the country where the business is."]));
    else if (found) out.push(ph("warn", `${L.phone} looks like ${found.kind}, not a local line for this location.`, [
      "Make a local number for this location the main phone, and add the central number as an additional phone.",
    ]));
    else out.push(ph("pass", `${L.phone} looks like a normal local number.`));
  }
  return out;
}

// ---------- Duplicates ----------

function duplicateCheck(f: Facts): Draft {
  const c = check("duplicates", "duplicates", "No duplicate listing nearby", 24, [SOURCES.guidelines, SOURCES.identity],
    "Only the listings Google Maps returned for the name and the category around the business are compared, not every listing on Google.",
    "A business may have only one profile per location (or one per service area). Duplicates, and several profiles sharing one phone number, are a common reason for suspension.");
  const L = f.listing;
  if (!L) return c("unknown", "Not checked: the listing itself couldn’t be read.");
  if (!f.neighbours.length) return c("unknown", "Google Maps returned no other listings to compare with.");
  const phone = last10(L.phone);
  const me = { lat: L.lat, lng: L.lng };
  const dupes: string[] = [];
  const shared: string[] = [];
  for (const n of f.neighbours) {
    if (n.placeId && n.placeId === L.placeId) continue;
    const sim = nameSimilarity(L.name, n.name);
    const d = distanceM(me, n);
    const sameAddress = plain(n.address) && plain(n.address) === plain(L.address);
    const samePhone = phone.length >= 8 && last10(n.phone) === phone;
    if (sim >= 0.6 && ((d != null && d <= 150) || sameAddress)) dupes.push(`${quote(n.name, 50)}${d != null ? ` (${Math.round(d)} m away)` : ""}`);
    else if (samePhone && sim < 0.6 && (d == null || d <= 5000)) shared.push(`${quote(n.name, 50)}${d != null ? ` (${(d / 1000).toFixed(1)} km away)` : ""}`);
  }
  if (dupes.length) return c("risk", `Possible duplicate${dupes.length > 1 ? "s" : ""} at the same place: ${dupes.slice(0, 3).join(", ")}.`, [
    "If it is your listing, don’t delete it: ask Google to merge it (Business Profile → Contact support, or the “Suggest an edit → Duplicate” option on Maps).",
    "If it is a different business, nothing to do, but keep your name different and clear.",
  ]);
  if (shared.length) return c("warn", `The same phone number is on another business: ${shared.slice(0, 3).join(", ")}.`, [
    "Give each business its own number. One phone on several profiles is a common sign of lead-generation spam.",
  ]);
  return c("pass", `No duplicate among ${f.neighbours.length} nearby and same-name listings.`);
}

// ---------- Reviews ----------

const INCENTIVE = /\b(discount|coupon|voucher|cash ?back|free [a-z ]{1,25}|gift|reward|in exchange|got .{0,20}(off|free)).{0,40}\b(review|rating|stars?)\b|\b(review|rating|5 stars?|five stars?)\b.{0,40}\b(discount|coupon|voucher|cash ?back|for free|gift|reward|% off)\b|\b(asked|told|requested) (me|us) to (give|leave|write|post) (a )?(5|five)[- ]stars?\b/i;
const GATING_HAPPY = /\b(if you (were|are|had|felt) (happy|satisfied|pleased|delighted)|happy with (our|the) service|loved (our|your) (service|experience)|had a (great|good|positive) experience)\b[^.]{0,120}\b(google|review)/i;
const GATING_UNHAPPY = /\b(if (you were |you are |you're )?(not|un)(happy|satisfied)|not satisfied|dissatisfied|had a (bad|poor|negative) experience|anything (went )?wrong)\b[^.]{0,120}\b(contact|email|call|tell us|let us know|message|reach)\b/i;
const SITE_INCENTIVE = /\b(review us|leave (us )?a review|rate us|5[- ]star review|google review)\b[^.]{0,80}\b(get|receive|win|discount|free|% off|coupon|cash ?back|voucher|gift)\b/i;

function reviewChecks(f: Facts): Draft[] {
  const out: Draft[] = [];
  const L = f.listing;
  const sample = f.reviews?.items ?? [];

  const pattern = check("review_pattern", "reviews", "Reviews arrive at a natural pace", 18, [SOURCES.content, SOURCES.reviewPatterns, SOURCES.gemini2026],
    "Only a sample of reviews is read. Google sees far more (reviewer accounts, devices, removed reviews), and a real busy week can look like a burst.",
    "Google acts on “unusual volumes or patterns” of reviews: many reviews in a short time, sets of 5-star reviews with no text, or reviews from one group of accounts.");
  const total = L?.reviews ?? null;
  const rating = L?.rating ?? null;
  const dated = sample.filter((r) => r.ageDays != null);
  if (f.reviews?.sortedNewest && dated.length >= 8) {
    const recent = dated.filter((r) => (r.ageDays as number) <= 14);
    const bare5 = recent.filter((r) => r.stars === 5 && !r.text.trim());
    const share = total ? recent.length / total : 0;
    const msg = `${recent.length} of the ${dated.length} newest reviews read are from the last 2 weeks${bare5.length ? `, ${bare5.length} of them 5 stars with no text` : ""}${total ? ` (the profile has ${total.toLocaleString("en-IN")} in all)` : ""}.`;
    const fix = ["Ask every customer the same way, over time, rather than in campaigns.", "Never buy reviews or ask friends, family or staff to post them."];
    if (recent.length >= 10 && (share >= 0.2 || bare5.length >= 6)) out.push(pattern("risk", msg, fix));
    else if (recent.length >= 6 && (share >= 0.1 || bare5.length >= 4)) out.push(pattern("warn", msg, fix));
    else out.push(pattern("pass", msg));
  } else if (rating != null && total != null && rating >= 4.95 && total >= 40) {
    out.push(pattern("warn", `A perfect ${rating.toFixed(1)} from ${total.toLocaleString("en-IN")} reviews is rare and draws a closer look. The review dates weren’t read${sample.length ? " (Google shares only a few, not in date order)" : ""}.`, [
      "Check that no review came from staff, family or a review seller, and that no customer got a reward for one.",
    ]));
  } else {
    out.push(pattern("unknown", `${rating != null && total != null ? `${rating.toFixed(1)} stars from ${total.toLocaleString("en-IN")} reviews, which isn’t unusual by itself. ` : ""}Not enough dated reviews were read to judge the pace${f.reviews?.source === "api" ? " (Google shares only five, not in date order)" : ""}.`));
  }

  const inc = check("review_incentive", "reviews", "No sign of paid or rewarded reviews", 26, [SOURCES.content, SOURCES.restrictions],
    "Only the review text that was read is searched for words about rewards. Most rewarded reviews don’t say so.",
    "Reviews can’t be paid for or rewarded in any way (discounts, gifts, free items), and businesses can’t ask for specific ratings or content.");
  if (!sample.length) out.push(inc("unknown", "No review text was read."));
  else {
    const hits = sample.filter((r) => INCENTIVE.test(r.text));
    if (hits.length) out.push(inc(hits.length >= 2 ? "risk" : "warn", `${hits.length} of ${sample.length} reviews read mention a reward or being asked for stars, e.g. ${quote(hits[0].text.replace(/\s+/g, " "), 120)}.`, [
      "Stop any discount, gift or reward tied to reviews, including ones staff offer at the counter.",
      "Don’t ask customers to remove a bad review in exchange for anything.",
    ]));
    else out.push(inc("pass", `None of the ${sample.length} reviews read mention rewards or being asked for 5 stars.`));
  }

  const gate = check("review_gating", "reviews", "Website doesn’t filter or reward reviews", 24, [SOURCES.content, SOURCES.restrictions],
    "Only the home page text is read. Gating often happens in emails, SMS or review apps, which can’t be seen.",
    "Asking only happy customers for Google reviews (review gating), or sending unhappy ones somewhere else, isn’t allowed. Nor is offering anything for a review.");
  const w = f.website;
  if (!w || w.error || w.status >= 400) out.push(gate("unknown", L && !L.website ? "The profile has no website to read." : "The website couldn’t be read."));
  else {
    const t = w.text;
    const gated = GATING_HAPPY.test(t) && GATING_UNHAPPY.test(t);
    const paid = SITE_INCENTIVE.exec(t)?.[0];
    if (paid) out.push(gate("risk", `The website offers something for a review: ${quote(paid, 120)}.`, ["Remove the offer from the website and anywhere else it appears."]));
    else if (gated) out.push(gate("risk", "The website sends happy customers to Google and unhappy ones to a private form or contact.", [
      "Ask every customer the same way, with one link to Google reviews.",
      "If you use a review app, turn off any “only send 4–5 stars to Google” setting.",
    ]));
    else out.push(gate("pass", "No review gating or review rewards were found on the home page."));
  }
  return out;
}

// ---------- Hours & content ----------

function hoursCheck(f: Facts): Draft {
  const c = check("hours", "hours", "Opening hours are believable", 14, [SOURCES.guidelines],
    "The hours are compared with the type of business, not with the times you really open.",
    "List the hours you serve customers. “Open 24 hours” only if you truly are, and never “24 hours” in the name. Some kinds of business (appointment-only, lodging) shouldn’t list hours at all.");
  const L = f.listing;
  if (!L) return c("unknown", "Not checked: the listing itself couldn’t be read.");
  if (!L.hours.length) return c("info", "No opening hours on the profile. That’s allowed, but customers and Google look for them.", ["Add the hours you serve customers."]);
  const allDay = L.hours.length === 7 && L.hours.every((h) => h.minutes === 1440);
  const cats = L.categories.join(" ");
  if (allDay && !OPEN_ALL_DAY.test(cats)) return c("warn", `Open 24 hours, 7 days a week, which is unusual for ${quote(L.categories[0] || "this type of business")}.`, [
    "Show only the hours someone answers or serves customers.",
    "If you really are open round the clock, keep photos and reviews that show it.",
  ]);
  if (allDay) return c("pass", "Open 24 hours, which is common for this type of business.");
  return c("pass", `Hours are set for ${L.hours.length} day${L.hours.length === 1 ? "" : "s"} and look normal.`);
}

function contentCheck(f: Facts): Draft {
  const c = check("content", "content", "Profile text follows the content rules", 14, [SOURCES.guidelines, SOURCES.content],
    "Only the description and name are read. Posts, products, photos and Q&A aren’t checked.",
    "The description shouldn’t hold links, sales offers or prices, or talk about other businesses. Prohibited goods and services can’t be offered at all.");
  const L = f.listing;
  if (!L) return c("unknown", "Not checked: the listing itself couldn’t be read.");
  const d = L.description;
  if (!d) return c("info", "No description to check. A short, factual one helps customers.");
  const problems: string[] = [];
  if (/https?:\/\/|www\.|\b[\w-]+\.(com|in|net|org|co|io)\b/i.test(d)) problems.push("a web address");
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(d)) problems.push("an email address");
  if (/(?:\+?\d[\s().-]?){9,}\d/.test(d)) problems.push("a phone number");
  const promo = d.match(/\b(\d{1,2}\s?% off|flat \d+|discount\w*|offer\w*|sale\b|lowest price|best price|cheapest|call now|book now|limited time|hurry)\b/i)?.[0];
  if (promo) problems.push(`sales wording (${quote(promo)})`);
  if (d.length > 750) problems.push(`more than 750 characters (${d.length})`);
  if (!problems.length) return c("pass", "The description has no links, contact details or sales offers.");
  return c(problems.some((p) => p.startsWith("a web") || p.startsWith("an email") || p.startsWith("a phone")) ? "warn" : "info",
    `The description has ${problems.join(", ")}.`, ["Rewrite the description as plain facts about the business. Put offers in posts."]);
}

// ---------- Report ----------

/** What each check is about, for the one-line summary. */
const TOPIC: Record<string, string> = {
  on_maps: "the listing is missing from Maps", in_search: "it doesn’t show for its own name", owner: "no verified owner",
  open: "it is marked closed", review_restriction: "a review warning from Google", name: "extra words in the business name",
  address_kind: "the type of address", service_area: "the address setting for a service business", category_scrutiny: "a closely watched category",
  category_fit: "the main category", website: "the website link", nap: "how well the website matches the profile", phone: "the phone number",
  duplicates: "a possible duplicate listing", review_pattern: "the pace of reviews", review_incentive: "rewarded reviews",
  review_gating: "review gating on the website", hours: "24-hour opening hours", content: "the description",
};
const listOf = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

export const AREA_ORDER: Area[] = ["status", "name", "address", "category", "contact", "duplicates", "reviews", "hours", "content"];
export const AREA_LABEL: Record<Area, string> = {
  status: "Listing status", name: "Business name", address: "Address", category: "Categories", contact: "Website and phone",
  duplicates: "Duplicates", reviews: "Reviews", hours: "Hours", content: "Profile content",
};
const VERDICT_RANK: Record<Verdict, number> = { risk: 0, warn: 1, info: 2, unknown: 3, pass: 4 };

export const levelOf = (score: number): Level => (score >= 60 ? "severe" : score >= 35 ? "high" : score >= 15 ? "moderate" : "low");
export const LEVEL_LABEL: Record<Level, string> = { low: "Low risk", moderate: "Moderate risk", high: "High risk", severe: "Severe risk" };

function stateOf(f: Facts, checks: CheckResult[]): State {
  const v = (k: string) => checks.find((x) => x.key === k)?.verdict;
  if (f.lookup === "missing") return "missing";
  if (f.lookup === "unavailable") return "unknown";
  if (v("review_restriction") === "risk") return "restricted";
  if (v("open") === "risk") return "closed";
  if (v("in_search") === "warn") return "hidden";
  if (v("owner") === "warn") return "unclaimed";
  return "live";
}

const HEADLINE: Record<State, string> = {
  missing: "Google Maps can’t find this listing",
  restricted: "Google has put a review restriction on this profile",
  closed: "Google shows this business as permanently closed",
  hidden: "The listing exists but doesn’t show in search",
  unclaimed: "The listing is live, but no verified owner manages it",
  live: "",
  unknown: "Google Maps couldn’t be reached to check this listing",
};

function recoveryFor(state: State, level: Level, checks: CheckResult[]): Recovery {
  const failing = checks.filter((c) => (c.verdict === "risk" || c.verdict === "warn") && c.fix.length).sort((a, b) => b.points - a.points);
  const urgent = state === "missing" || state === "restricted" || state === "hidden" || state === "closed";
  return {
    urgent,
    fixFirst: failing.map((c) => { const t = TOPIC[c.key] ?? c.title; return `${t[0].toUpperCase()}${t.slice(1)}: ${c.fix[0]}`; }),
    evidence: [
      "Business registration certificate (in India: GST, Udyam or Shop & Establishment certificate)",
      "Business licence or trade licence for this location",
      "Tax certificate in the business name",
      "A utility bill (electricity, phone, water or internet) in the business name at the listed address",
      "Name and address on every document exactly as on the profile",
    ],
    steps: [
      { title: "See what Google says", text: "Sign in to Business Profile with the owner account and read the status message: suspended, disabled, restricted, or needs verification. If your Google account itself is restricted, lift that first on the My accounts page, because a restricted account suspends every profile it manages.", url: SOURCES.fix.url },
      { title: "Fix everything first", text: "Correct the name, address, categories, phone and website in one go, using the list above. Don’t keep editing during the appeal.", url: SOURCES.guidelines.url },
      { title: "Prepare your evidence", text: "Scan the documents listed here. They must show the same name and address as the profile. Photos of signage, and a short video walking from the street to the door, help if Google asks for video verification.", url: SOURCES.video.url },
      { title: "Appeal in the Appeals tool", text: "Pick the profile and the decision, explain in a few plain sentences why it follows the guidelines, and upload the documents in the form. You can appeal a decision only once, so send everything together.", url: SOURCES.appeal.url },
      { title: "Wait for the email", text: "Google answers by email, usually within 5 business days. The Appeals tool shows Submitted, Approved or Not approved. Reviews and photos usually come back when a profile is reinstated.", url: SOURCES.appeal.url },
    ],
    dont: [
      "Don’t create a new profile for the business: duplicates make things worse.",
      "Don’t send several appeals for the same decision.",
      ...(level === "severe" || level === "high" ? ["Don’t change the name or main category again while you wait."] : []),
    ],
  };
}

export function assess(f: Facts): SuspensionReport {
  const drafts = [
    ...statusChecks(f), nameCheck(f), ...addressChecks(f), ...categoryChecks(f), ...contactChecks(f),
    duplicateCheck(f), ...reviewChecks(f), hoursCheck(f), contentCheck(f),
  ];
  const checks = drafts.map(finish).sort((a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area));
  const state = stateOf(f, checks);
  const raw = checks.reduce((s, c) => s + c.points, 0);
  const score = state === "missing" ? 100 : Math.min(99, raw);
  const level = state === "missing" ? "severe" : levelOf(score);
  const counts = { pass: 0, warn: 0, risk: 0, info: 0, unknown: 0 } as Record<Verdict, number>;
  for (const c of checks) counts[c.verdict]++;
  const L = f.listing;
  const worst = [...checks].sort((a, b) => VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict] || b.points - a.points).filter((c) => c.verdict === "risk" || c.verdict === "warn");
  const headline = HEADLINE[state] || (level === "low" ? "No sign of suspension risk" : `${LEVEL_LABEL[level]} of suspension`);
  const summary = state === "missing"
    ? "Google Maps can’t open this listing. It may have been suspended (removed), merged into another listing, or deleted. The owner can see the reason in Business Profile."
    : worst.length
      ? `${worst.length} thing${worst.length === 1 ? "" : "s"} to look at${worst.length > 3 ? ", most of all" : ""}: ${listOf(worst.slice(0, 3).map((c) => TOPIC[c.key] ?? c.title.toLowerCase()))}.`
      : "Nothing in the public data breaks Google’s rules. Keep it that way: edit rarely, and keep your name, address and phone the same everywhere.";
  return {
    version: 1,
    checkedAt: f.checkedAt,
    placeId: f.placeId,
    business: {
      name: L?.name || f.basic.name, address: L?.address || f.basic.address, category: L?.categories[0] || f.basic.category,
      mapsUrl: L?.mapsUrl || "", photo: L?.photo || "", rating: L?.rating ?? null, reviews: L?.reviews ?? null, website: L?.website || "", phone: L?.phone || "",
    },
    state, score, level, headline, summary, checks, counts,
    recovery: recoveryFor(state, level, checks),
    sources: { website: Boolean(f.website && !f.website.error), reviews: f.reviews?.source ?? null, reviewsRead: f.reviews?.items.length ?? 0, neighbours: f.neighbours.length },
  };
}

export const VERDICT_LABEL: Record<Verdict, string> = { pass: "OK", warn: "Check", risk: "Risk", info: "Note", unknown: "Not checked" };
export const COUNT_LABEL: Record<Verdict, string> = { risk: "at risk", warn: "to check", pass: "OK", info: "notes", unknown: "not checked" };

/** A warning above the checks when the listing is not plainly live. */
export const STATE_NOTE: Partial<Record<State, { tone: "red" | "amber"; text: string }>> = {
  missing: { tone: "red", text: "Google Maps can’t open this listing. That is how a hard suspension (removal) looks from outside, but a merge, a closure or a deleted profile look the same. Sign in to Business Profile to see the reason, then follow the fix and appeal plan below." },
  restricted: { tone: "red", text: "Google shows a notice about reviews on this profile. This is a penalty for fake engagement: new reviews may be paused and old ones removed." },
  closed: { tone: "red", text: "The listing is marked permanently closed. If the business is open, reopen it in Business Profile and look for edits you didn’t make." },
  hidden: { tone: "amber", text: "The listing opens by its link but didn’t come up when its own name was searched. It may be filtered or limited. Check again from a phone near the business before you act." },
  unclaimed: { tone: "amber", text: "Google offers “Claim this business”. If you verified this profile before, it may have been disabled (a soft suspension) or lost its verification." },
  unknown: { tone: "amber", text: "Google Maps couldn’t be reached, so the listing’s status wasn’t checked. Try again in a few minutes." },
};

export const SOFT_HARD = "These are industry words; Google only says “suspended or disabled”. A hard suspension removes the listing from Search and Maps. A soft one (disabled) keeps it visible but locks the owner out, so it can’t be seen from outside: only Business Profile shows it.";

/** Where the facts came from, and what this report is not. */
export function sourceNote(r: SuspensionReport): string {
  const s = r.sources;
  const reviews = s.reviewsRead ? `, ${s.reviewsRead} reviews (${s.reviews === "extension" ? "newest first, read by your PitchGix extension" : "shared by Google’s Places API"})` : "";
  return `Read from public data: Google Maps${s.website ? ", the website’s home page" : ""}${reviews}${s.neighbours ? ` and ${s.neighbours} listings nearby` : ""}. `
    + "Only the owner can see the profile’s real status in Business Profile. This is guidance based on Google’s published rules, not a decision by Google.";
}

/** "Suspension check - Name - 2026-12-22.pdf" */
export function reportFileName(r: SuspensionReport, ext: "pdf" | "docx" | "txt"): string {
  const name = r.business.name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Business";
  const date = new Date(r.checkedAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return `Suspension check - ${name} - ${date}.${ext}`;
}

/** The report as plain text, for copying into an email or a ticket. */
export function reportText(r: SuspensionReport, link = ""): string {
  const lines = [
    `Google Business Profile suspension check: ${r.business.name}`,
    r.business.address,
    `Checked ${new Date(r.checkedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`,
    "",
    `${r.headline}. Risk score ${r.score}/100 (${LEVEL_LABEL[r.level]}).`,
    r.summary,
    "",
  ];
  for (const area of AREA_ORDER) {
    const list = r.checks.filter((c) => c.area === area);
    if (!list.length) continue;
    lines.push(`${AREA_LABEL[area]}`);
    for (const c of list) lines.push(`- [${VERDICT_LABEL[c.verdict]}] ${c.title}: ${c.found}${c.fix.length && (c.verdict === "risk" || c.verdict === "warn") ? ` Fix: ${c.fix[0]}` : ""}`);
    lines.push("");
  }
  if (r.recovery.fixFirst.length || r.recovery.urgent) {
    lines.push("If the profile is suspended", ...r.recovery.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.text}`), "");
  }
  lines.push("Based on public data and Google’s Business Profile guidelines. Only the owner can see the profile’s real status in Business Profile.");
  if (link) lines.push(link);
  return lines.join("\n");
}
