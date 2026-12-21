// The campaign wizard's data: its shape, checks and the draft kept in this browser.
// The Google Maps lookup that fills it is in ./lookup.ts.
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const SOCIALS = [
  { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/yourpage" },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/yourname" },
  { key: "x", label: "X (Twitter)", placeholder: "https://x.com/yourname" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/company/yourname" },
  { key: "tiktok", label: "TikTok", placeholder: "https://tiktok.com/@yourname" },
  { key: "youtube", label: "YouTube", placeholder: "https://youtube.com/@yourname" },
  { key: "pinterest", label: "Pinterest", placeholder: "https://pinterest.com/yourname" },
] as const;
export const SITE_CATEGORIES = ["Automotive", "Beauty & Wellness", "Food & Drink", "Health & Medical", "Home Services", "Legal & Finance", "Real Estate", "Retail & Shopping", "Travel & Leisure", "Other"];

/** Suggestions for the niche; any other text is fine too. */
export const NICHES: Record<string, string[]> = {
  Automotive: ["Auto repair", "Car detailing", "Tyre shop"], "Beauty & Wellness": ["Hair salon", "Day spa", "Nail studio"],
  "Food & Drink": ["Plant-based restaurant", "Coffee shop", "Catering"], "Health & Medical": ["Family dentistry", "Physiotherapy", "Optician"],
  "Home Services": ["Emergency plumbing", "Electrician", "Roofing"], "Legal & Finance": ["Family law", "Accounting", "Mortgage broker"],
  "Real Estate": ["Letting agent", "Property management", "Commercial property"], "Retail & Shopping": ["Furniture", "Florist", "Pet supplies"],
  "Travel & Leisure": ["Boutique hotel", "Tour operator", "Fitness studio"],
};

export type SocialKey = (typeof SOCIALS)[number]["key"];
export type Hours = { open: boolean; from: string; to: string };
export type DirectionMap = { poi: string; iframe: string };
export type BusinessSetup = {
  name: string; slug: string; description: string;
  siteCategory: string; niche: string; gbpCategories: string[];
  mapEmbed: string;
  contactName: string; phone: string; email: string; website: string;
  whatsapp: string; priceRange: string; rating: string; reviewCount: string;
  address: string; city: string; region: string; postcode: string; country: string; latitude: string; longitude: string;
  hours: Hours[];
  /** Links to media. Uploaded files are kept apart, in the wizard. */
  logoUrl: string; videoUrl: string; galleryUrls: string;
  products: string[];
  social: Record<SocialKey, string>;
  /** Which address citations link to: the website above, or one of its own. */
  citationMode: "website" | "custom"; citationUrl: string;
  directionMaps: [DirectionMap, DirectionMap];
  schema: string; drivingDirection: string;
};

const noSocial: Record<SocialKey, string> = { facebook: "", instagram: "", x: "", linkedin: "", tiktok: "", youtube: "", pinterest: "" };
const week = (weekday: Hours, saturday: Hours, sunday: Hours): Hours[] => DAYS.map((_, i) => ({ ...(i < 5 ? weekday : i === 5 ? saturday : sunday) }));
const closed: Hours = { open: false, from: "09:00", to: "17:00" };

export const EMPTY: BusinessSetup = {
  name: "", slug: "", description: "", siteCategory: "", niche: "", gbpCategories: [], mapEmbed: "",
  contactName: "", phone: "", email: "", website: "", whatsapp: "", priceRange: "", rating: "", reviewCount: "",
  address: "", city: "", region: "", postcode: "", country: "", latitude: "", longitude: "",
  hours: week({ ...closed, open: true }, closed, closed),
  logoUrl: "", videoUrl: "", galleryUrls: "", products: [], social: noSocial, citationMode: "website", citationUrl: "",
  directionMaps: [{ poi: "", iframe: "" }, { poi: "", iframe: "" }], schema: "", drivingDirection: "",
};

export const slugify = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** JSON-LD made from the fields that are filled in. */
export function buildSchema(b: BusinessSetup): string {
  const links = Object.values(b.social).filter(Boolean);
  const address = { streetAddress: b.address, addressLocality: b.city, addressRegion: b.region, postalCode: b.postcode, addressCountry: b.country };
  const some = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
  const hours = b.hours.flatMap((h, i) => (h.open ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: DAYS[i], opens: h.from, closes: h.to }] : []));
  return JSON.stringify({
    "@context": "https://schema.org", "@type": "LocalBusiness",
    ...some({ name: b.name, description: b.description, url: b.website, telephone: b.phone, email: b.email, priceRange: b.priceRange, logo: b.logoUrl }),
    ...(Object.values(address).some(Boolean) ? { address: { "@type": "PostalAddress", ...some(address) } } : {}),
    ...(b.latitude && b.longitude ? { geo: { "@type": "GeoCoordinates", latitude: Number(b.latitude), longitude: Number(b.longitude) } } : {}),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    ...(links.length ? { sameAs: links } : {}),
  }, null, 2);
}

export function parseUrl(s: string): URL | null {
  try { const u = new URL(s.trim()); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u : null; } catch { return null; }
}
const isGoogle = (host: string) => /^(www\.|maps\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);

/** Is this the <iframe> code of Google Maps' "Embed a map"? */
export function isMapEmbed(code: string): boolean {
  const src = code.match(/<iframe\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i)?.[1];
  const u = src ? parseUrl(src.replace(/&amp;/g, "&")) : null;
  return !!u && u.protocol === "https:" && isGoogle(u.hostname) && u.pathname.startsWith("/maps");
}

function isJsonObject(s: string): boolean {
  try { const v: unknown = JSON.parse(s.replace(/^\s*<script[^>]*>/i, "").replace(/<\/script>\s*$/i, "")); return typeof v === "object" && v !== null; } catch { return false; }
}

export const galleryLinks = (text: string) => [...new Set(text.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean))];

/** What stops Step 1, in the order of the page. Keys match the fields' `data-field`. */
export function checkBusiness(b: BusinessSetup): Record<string, string> {
  const e: Record<string, string> = {};
  const url = (key: string, v: string) => { if (v.trim() && !parseUrl(v)) e[key] = "Enter a full link, starting with https://"; };
  const coord = (key: string, v: string, max: number) => { if (v.trim() && !(Math.abs(Number(v)) <= max)) e[key] = `Enter a number from -${max} to ${max}.`; };
  const map = (key: string, v: string) => { if (v.trim() && !isMapEmbed(v)) e[key] = "Paste the full <iframe> code from Google Maps, under Share, Embed a map."; };
  if (!b.name.trim()) e.name = "Enter the company name.";
  if (!b.slug) e.slug = "Enter a slug.";
  else if (slugify(b.slug) !== b.slug) e.slug = "Use small letters, numbers and single hyphens.";
  if (!b.siteCategory) e.siteCategory = "Choose a site category.";
  map("mapEmbed", b.mapEmbed);
  if (!b.address.trim()) e.address = "Enter the street address.";
  if (!b.city.trim()) e.city = "Enter the city.";
  if (!b.country.trim()) e.country = "Enter the country.";
  if (b.citationMode === "website" && !b.website.trim()) e.website = "Enter the website, or choose a custom citation URL below.";
  url("website", b.website);
  const phone = (key: string, v: string) => { if (v.trim() && !/^[+()\d\s.-]{6,}$/.test(v.trim())) e[key] = "Enter a valid phone number."; };
  if (!b.phone.trim()) e.phone = "Enter a phone number.";
  phone("phone", b.phone);
  if (b.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim())) e.email = "Enter a valid email address.";
  phone("whatsapp", b.whatsapp);
  if (b.rating.trim() && !(Number(b.rating) >= 0 && Number(b.rating) <= 5)) e.rating = "Enter a rating from 0 to 5.";
  if (b.reviewCount.trim() && !/^\d+$/.test(b.reviewCount.trim())) e.reviewCount = "Enter a whole number.";
  coord("latitude", b.latitude, 90);
  coord("longitude", b.longitude, 180);
  b.hours.forEach((h, i) => { if (h.open && (!h.from || !h.to || h.from === h.to)) e[`hours-${i}`] = "Set an opening and a closing time."; });
  url("logoUrl", b.logoUrl);
  url("videoUrl", b.videoUrl);
  if (galleryLinks(b.galleryUrls).some((x) => !parseUrl(x))) e.galleryUrls = "Every image needs a full link, starting with https://";
  SOCIALS.forEach((s) => url(s.key, b.social[s.key]));
  if (b.citationMode === "custom") { if (b.citationUrl.trim()) url("citationUrl", b.citationUrl); else e.citationUrl = "Enter the citation URL."; }
  b.directionMaps.forEach((m, i) => {
    if (m.iframe.trim() && !m.poi.trim()) e[`poi-${i}`] = "Name the place this map starts from.";
    map(`iframe-${i}`, m.iframe);
  });
  if (b.schema.trim() && !isJsonObject(b.schema)) e.schema = "This is not valid JSON.";
  return e;
}

/** `strategy` is checked by readStrategy(); drafts saved before Step 2 existed have none. */
export type Draft = { v: 1; savedAt: string; business: BusinessSetup; strategy?: unknown };
const DRAFT_KEY = "pgx-campaign-draft", DRAFT_EVENT = "pgx-campaign-draft";
export const readDraft = () => { try { return localStorage.getItem(DRAFT_KEY) ?? ""; } catch { return ""; } };
export function parseDraft(raw: string): Draft | null {
  try {
    const d = JSON.parse(raw) as Draft;
    // fields added since the draft was saved start empty; a draft with a field of another kind is ignored
    const business: BusinessSetup = { ...EMPTY, ...d.business, social: { ...noSocial, ...d.business.social } };
    return d.v === 1 && Object.keys(EMPTY).every((k) => typeof business[k as keyof BusinessSetup] === typeof EMPTY[k as keyof BusinessSetup]) ? { ...d, business } : null;
  } catch { return null; }
}
/** Saves the draft, or removes it with null. False when the browser refuses to store it. */
export function writeDraft(business: BusinessSetup | null, strategy?: unknown): boolean {
  try {
    if (business) localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, savedAt: new Date().toISOString(), business, strategy } satisfies Draft));
    else localStorage.removeItem(DRAFT_KEY);
  } catch { return false; }
  window.dispatchEvent(new Event(DRAFT_EVENT));
  return true;
}
export function watchDraft(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(DRAFT_EVENT, cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(DRAFT_EVENT, cb); };
}
